import json

from django.conf import settings
from django.contrib import messages
from django.contrib.messages import get_messages
from django.contrib.auth import login, logout
from django.core.exceptions import ValidationError
from django.utils.html import escape
from django.core.mail import EmailMultiAlternatives, send_mail
from django.db import transaction
from django.db.models import IntegerField, Sum
from django.db.models.functions import Coalesce
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.template.loader import render_to_string
from django.urls import reverse
from django.views.decorators.http import require_http_methods, require_POST
from django.views.decorators.csrf import ensure_csrf_cookie

from Administrador.models import Banner, Categoria, Producto, VarianteProducto
from Cliente.forms import (
    ConsultaContactoForm,
    DatosEntregaForm,
    DatosPerfilForm,
    InicioSesionClienteForm,
    RegistroClienteForm,
)
from Cliente.models import ConsultaContacto, ItemCarrito, Pedido, RespuestaConsulta, Usuario


def _json_data(request):
    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return data if isinstance(data, dict) else None


def _form_error(form):
    return "; ".join(
        str(error)
        for errors in form.errors.values()
        for error in errors
    )


def _productos_publicados():
    return (
        Producto.objects.select_related("categoria")
        .prefetch_related("variantes")
        .annotate(
            stock_calculado=Coalesce(
                Sum("variantes__stock"),
                0,
                output_field=IntegerField(),
            )
        )
        .order_by("-id")
    )


ORDEN_TALLES = ("XXS", "XS", "S", "M", "L", "XL", "XXL", "XXXL")


def _orden_talle(variante):
    """Ordena S, M, L, XL... y los talles numéricos de menor a mayor."""
    talle = variante.talle.strip().upper()
    if talle in ORDEN_TALLES:
        return (0, ORDEN_TALLES.index(talle), "")
    try:
        return (1, float(talle.replace(",", ".")), "")
    except ValueError:
        return (2, 0, talle)


def _variantes_por_color(producto):
    """Agrupa las variantes del producto por color, con los talles ordenados."""
    grupos = {}
    for variante in producto.variantes.all():
        grupos.setdefault(variante.color or "Único", []).append(variante)
    return [
        {"nombre": color, "variantes": sorted(variantes, key=_orden_talle)}
        for color, variantes in sorted(grupos.items())
    ]


def _producto_cards(productos):
    cards = []
    for producto in productos:
        colores = _variantes_por_color(producto)
        cards.append(
            {
                "producto": producto,
                "variante": next(
                    (variante for variante in producto.variantes.all() if variante.stock > 0),
                    None,
                ),
                "colores": colores,
                "varios_colores": len(colores) > 1,
            }
        )
    return cards


@ensure_csrf_cookie
def mostrar_index(request):
    Usuario.eliminar_cuentas_vencidas()
    productos = list(_productos_publicados().filter(stock_calculado__gt=0)[:4])
    banners = Banner.objects.filter(activo=True).prefetch_related("productos")
    return render(
        request,
        "Cliente/index.html",
        {
            "productos_destacados": _producto_cards(productos),
            "banners_activos": banners,
        },
    )


@ensure_csrf_cookie
def mostrar_tienda(request):
    return render(
        request,
        "Cliente/tienda.html",
        {
            "productos": _producto_cards(_productos_publicados()),
            "categorias": Categoria.objects.order_by("nombre"),
            "talles": (
                VarianteProducto.objects.order_by("talle")
                .values_list("talle", flat=True)
                .distinct()
            ),
        },
    )


@ensure_csrf_cookie
def mostrar_sobre_nosotros(request):
    return render(request, "Cliente/sobre_nosotros.html")


def _contexto_legal(request):
    """Con cuenta de administrador las páginas legales se ven dentro de la consola; el resto, en la tienda."""
    user = request.user
    es_admin = user.is_authenticated and (user.is_staff or user.is_superuser)
    return {
        "es_admin": es_admin,
        "layout_base": "Administrador/panel.html" if es_admin else "Cliente/index.html",
    }


@ensure_csrf_cookie
def mostrar_terminos_condiciones(request):
    return render(
        request,
        "Administrador/includes/modals/terminos_condiciones.html",
        _contexto_legal(request),
    )


@ensure_csrf_cookie
def mostrar_politica_privacidad(request):
    return render(
        request,
        "Administrador/includes/modals/politica_privacidad.html",
        _contexto_legal(request),
    )


@require_POST
def registrar_cliente(request):
    data = _json_data(request)
    if data is None:
        return JsonResponse({"error": "La solicitud no contiene datos válidos."}, status=400)
    form = RegistroClienteForm(data=data)
    if not form.is_valid():
        return JsonResponse({"error": _form_error(form)}, status=400)
    with transaction.atomic():
        user = form.save()
    return JsonResponse(
        {
            "id": user.pk,
            "username": user.username,
            "email": user.email,
            "message": "Cuenta creada correctamente.",
        },
        status=201,
    )


@require_POST
def iniciar_sesion_cliente(request):
    Usuario.eliminar_cuentas_vencidas()
    data = _json_data(request)
    if data is None:
        return JsonResponse({"error": "La solicitud no contiene datos válidos."}, status=400)
    form = InicioSesionClienteForm(request, data=data)
    if not form.is_valid():
        return JsonResponse({"error": _form_error(form)}, status=400)
    user = form.get_user()
    if user.is_staff or user.is_superuser:
        return JsonResponse({"error": "Las credenciales no son válidas."}, status=400)
    login(request, user)
    return JsonResponse(
        {
            "message": "Inicio de sesión correcto.",
            "redirect_url": "/cliente/",
        }
    )


@require_POST
def cerrar_sesion_cliente(request):
    logout(request)
    return JsonResponse({"message": "Sesión cerrada correctamente.", "redirect_url": "/cliente/"})


def _etiqueta_variante(variante):
    """Texto que se muestra en el carrito: "Talle M" o "Talle M · Rojo"."""
    etiqueta = f"Talle {variante.talle}"
    if variante.color and variante.color != "Único":
        etiqueta += f" · {variante.color}"
    return etiqueta


def _carrito_data(user):
    items = user.carrito.items.select_related(
        "variante__producto"
    ).order_by("pk")
    return [
        {
            "item_id": item.pk,
            "variant_id": item.variante_id,
            "name": item.variante.producto.nombre,
            "price": str(item.variante.producto.precio),
            "size": _etiqueta_variante(item.variante),
            "image": item.variante.producto.imagen.url if item.variante.producto.imagen else "",
            "qty": item.cantidad,
        }
        for item in items
    ]


@require_http_methods(["GET", "POST"])
def gestionar_carrito(request):
    if not request.user.is_authenticated or request.user.is_staff:
        return JsonResponse({"error": "Iniciá sesión como cliente para usar el carrito."}, status=401)

    if request.method == "GET":
        return JsonResponse({"items": _carrito_data(request.user)})

    data = _json_data(request)
    if data is None:
        return JsonResponse({"error": "La solicitud no contiene datos válidos."}, status=400)

    action = data.get("action")
    perfil = request.user.perfil
    if perfil.eliminacion_pendiente and action == "add":
        return JsonResponse(
            {"error": "No podés agregar productos mientras tu cuenta está en proceso de eliminación."},
            status=403,
        )

    if action == "add":
        try:
            variant_id = int(data.get("variant_id"))
        except (TypeError, ValueError):
            return JsonResponse({"error": "Seleccioná una variante válida."}, status=400)
        variante = get_object_or_404(VarianteProducto, pk=variant_id)
        if variante.stock < 1:
            return JsonResponse({"error": "Esta variante no tiene stock disponible."}, status=400)
        item, created = ItemCarrito.objects.get_or_create(
            carrito=request.user.carrito,
            variante=variante,
            defaults={"cantidad": 1},
        )
        if not created:
            if item.cantidad >= variante.stock:
                return JsonResponse({"error": "No hay más unidades disponibles."}, status=400)
            item.cantidad += 1
            item.save(update_fields=["cantidad"])
    elif action in {"set", "remove"}:
        try:
            item_id = int(data.get("item_id"))
        except (TypeError, ValueError):
            return JsonResponse({"error": "El artículo del carrito no es válido."}, status=400)
        item = get_object_or_404(
            ItemCarrito.objects.select_related("variante"),
            pk=item_id,
            carrito__usuario=request.user,
        )
        if action == "remove":
            item.delete()
        else:
            try:
                quantity = int(data.get("quantity"))
            except (TypeError, ValueError):
                return JsonResponse({"error": "La cantidad no es válida."}, status=400)
            if perfil.eliminacion_pendiente and quantity > item.cantidad:
                return JsonResponse(
                    {"error": "No podés aumentar el carrito mientras tu cuenta está en proceso de eliminación."},
                    status=403,
                )
            if quantity <= 0:
                item.delete()
            elif quantity > item.variante.stock:
                return JsonResponse({"error": "La cantidad supera el stock disponible."}, status=400)
            else:
                item.cantidad = quantity
                item.save(update_fields=["cantidad"])
    elif action == "clear":
        request.user.carrito.items.all().delete()
    else:
        return JsonResponse({"error": "La acción del carrito no es válida."}, status=400)

    return JsonResponse({"items": _carrito_data(request.user)})


@require_POST
def actualizar_datos_perfil(request):
    if not request.user.is_authenticated or request.user.is_staff or request.user.is_superuser:
        return JsonResponse({"error": "Iniciá sesión como cliente para editar tus datos."}, status=401)

    data = _json_data(request)
    if data is None:
        return JsonResponse({"error": "La solicitud no contiene datos válidos."}, status=400)

    perfil = request.user.perfil
    datos_formulario = data.copy()
    for campo in DatosPerfilForm.Meta.fields:
        if campo not in datos_formulario:
            datos_formulario[campo] = getattr(perfil, campo)

    form = DatosPerfilForm(datos_formulario, instance=perfil)
    if not form.is_valid():
        return JsonResponse({"error": _form_error(form)}, status=400)

    perfil = form.save(commit=False)
    perfil.save(update_fields=list(DatosPerfilForm.Meta.fields))
    return JsonResponse(
        {
            "message": "Tus datos se guardaron correctamente.",
            "telefono": perfil.telefono,
            "ciudad": perfil.ciudad,
            "direccion": perfil.direccion,
        }
    )


@ensure_csrf_cookie
def mostrar_perfil(request):
    Usuario.eliminar_cuentas_vencidas()
    if not request.user.is_authenticated or request.user.is_staff:
        return redirect("index")
    perfil = request.user.perfil
    # Consultas que mandó con el correo de su cuenta, con o sin respuesta del administrador.
    # Las respuestas que todavía no vio se marcan "nuevas" en esta visita y quedan como leídas para la próxima.
    if request.user.email:
        consultas_cliente = list(
            ConsultaContacto.objects.filter(email__iexact=request.user.email)
            .prefetch_related("respuestas")
            .order_by("-fecha", "-pk")
        )
    else:
        consultas_cliente = []
    nuevas = {
        respuesta.pk
        for consulta in consultas_cliente
        for respuesta in consulta.respuestas.all()
        if not respuesta.leida
    }
    respuesta = render(
        request,
        "Cliente/perfil.html",
        {
            "perfil": perfil,
            "pedidos": perfil.pedidos_anteriores(),
            "consultas_cliente": consultas_cliente,
            "respuestas_nuevas": nuevas,
            "cantidad_nuevas": len(nuevas),
        },
    )
    if nuevas:
        RespuestaConsulta.objects.filter(pk__in=nuevas).update(leida=True)
    return respuesta


@require_POST
def crear_pedido(request):
    if not request.user.is_authenticated or request.user.is_staff:
        return JsonResponse({"error": "Iniciá sesión como cliente para comprar."}, status=401)
    if request.user.perfil.eliminacion_pendiente:
        return JsonResponse(
            {"error": "Cancelá la eliminación de tu cuenta antes de realizar una compra."},
            status=403,
        )

    data = _json_data(request)
    if data is None:
        return JsonResponse({"error": "La solicitud no contiene datos válidos."}, status=400)

    form = DatosEntregaForm(data)
    if not form.is_valid():
        return JsonResponse({"error": _form_error(form)}, status=400)

    try:
        pedido = Pedido.crear_desde_carrito(request.user, **form.cleaned_data)
    except ValidationError as error:
        return JsonResponse({"error": " ".join(error.messages)}, status=400)

    return JsonResponse(
        {
            "codigo": pedido.codigo,
            "total": str(pedido.total),
            "estado_pago": "pendiente",
            "message": "Pedido registrado correctamente.",
        },
        status=201,
    )


@require_POST
def cancelar_pedido(request):
    """El cliente cancela uno de sus pedidos, siempre que todavía no se haya enviado."""
    if not request.user.is_authenticated or request.user.is_staff:
        return JsonResponse({"error": "Iniciá sesión como cliente."}, status=401)

    data = _json_data(request)
    if data is None:
        return JsonResponse({"error": "La solicitud no contiene datos válidos."}, status=400)

    try:
        pedido_id = int(data.get("pedido"))
    except (TypeError, ValueError):
        return JsonResponse({"error": "El pedido no es válido."}, status=400)

    # Solo puede cancelar pedidos propios; si es de otra persona responde 404.
    pedido = get_object_or_404(Pedido, pk=pedido_id, usuario=request.user)

    try:
        pedido.cancelar()
    except ValidationError as error:
        return JsonResponse({"error": " ".join(error.messages)}, status=400)

    return JsonResponse(
        {
            "codigo": pedido.codigo,
            "estado": pedido.estado,
            "message": "Pedido cancelado correctamente.",
        }
    )


@require_POST
@require_POST
def gestionar_eliminacion_cuenta(request):
    """Programa o cancela la eliminación de la cuenta del cliente."""
    data = _json_data(request)
    if data is None:
        return JsonResponse({"error": "La solicitud no contiene datos válidos."}, status=400)
    return _cambiar_eliminacion_cuenta(request, data.get("action"))


@require_POST
def programar_eliminacion_cuenta(request):
    return _cambiar_eliminacion_cuenta(request, "programar")


@require_POST
def cancelar_eliminacion_cuenta(request):
    return _cambiar_eliminacion_cuenta(request, "cancelar")


def _cambiar_eliminacion_cuenta(request, action):
    if not request.user.is_authenticated or request.user.is_staff or request.user.is_superuser:
        return JsonResponse({"error": "Iniciá sesión como cliente."}, status=401)

    perfil = request.user.perfil
    if action not in {"programar", "cancelar"}:
        return JsonResponse({"error": "La acción no es válida."}, status=400)

    try:
        if action == "programar":
            perfil.programar_eliminacion()
        else:
            perfil.cancelar_eliminacion()
    except ValidationError as error:
        return JsonResponse({"error": " ".join(error.messages)}, status=400)

    return JsonResponse(
        {
            "eliminacion_programada": (
                perfil.eliminacion_programada.isoformat()
                if perfil.eliminacion_programada
                else None
            ),
            "dias_restantes": perfil.dias_restantes,
        }
    )


@require_POST
def enviar_consulta_contacto(request):
    form = ConsultaContactoForm(request.POST)
    if not form.is_valid():
        errores = {
            campo: [str(error) for error in lista]
            for campo, lista in form.errors.items()
        }
        return JsonResponse({"ok": False, "errors": errores}, status=400)

    # La consulta queda guardada en el panel aunque el correo falle.
    consulta = form.save()

    # Correo HTML al administrador
    try:
        html = render_to_string(
            "Cliente/emails/correo_consulta.html",
            {
                "consulta": consulta,
                "url_panel": request.build_absolute_uri(
                    reverse("administrador:consultas")
                ),
            },
        )
        correo = EmailMultiAlternatives(
            subject=f"Nueva consulta de {consulta.nombre}",
            body=(
                f"Nueva consulta #{consulta.pk}\n\n"
                f"Nombre: {consulta.nombre}\n"
                f"Correo: {consulta.email}\n\n"
                f"{consulta.mensaje}"
            ),
            to=[settings.EMAIL_CONSULTAS],
            reply_to=[consulta.email],
        )
        correo.attach_alternative(html, "text/html")
        correo.send()
    except Exception:
        pass

    # Respuesta automática al cliente (acuse de recibo).
    # El asunto lleva el número de consulta para que cada acuse sea distinto: Gmail manda a spam
    # o agrupa los mensajes idénticos repetidos al mismo destinatario.
    enviados = send_mail(
        subject=f"Recibimos tu consulta #{consulta.pk} - Moon Shop",
        message=(
            f"Hola {consulta.nombre},\n\n"
            f"Gracias por comunicarte con nosotros. Recibimos tu consulta #{consulta.pk} "
            "y te responderemos a la brevedad.\n\n"
            f"Tu mensaje:\n{consulta.mensaje}\n\n"
            "Atentamente,\n"
            "El equipo de Moon Shop."
        ),
        html_message=(
            f"<p>Hola {escape(consulta.nombre)},</p>"
            f"<p>Gracias por comunicarte con nosotros. Recibimos tu consulta #{consulta.pk} "
            "y te responderemos a la brevedad.</p>"
            f"<p><strong>Tu mensaje:</strong><br>{escape(consulta.mensaje)}</p>"
            "<p>Atentamente,<br>El equipo de Moon Shop.</p>"
        ),
        from_email=settings.DEFAULT_FROM_EMAIL,
        recipient_list=[consulta.email],
        fail_silently=True,
    )
    if not enviados:
        # fail_silently=True esconde el error: lo dejamos a la vista en la terminal del runserver.
        print(f"[Moon Shop] No se pudo enviar el acuse de recibo a {consulta.email}")

    # Mensaje flash para Toastr. Como el formulario se envía por fetch (sin recargar),
    # se leen acá y se devuelven en el JSON para que no reaparezcan en la próxima página.
    messages.success(request, "¡Tu mensaje ha sido enviado con éxito!")
    avisos = [{"tags": aviso.tags, "text": str(aviso)} for aviso in get_messages(request)]

    return JsonResponse({"ok": True, "messages": avisos})