import json
from datetime import timedelta
from urllib.parse import urlencode

from django.contrib.auth import authenticate, get_user_model, login, logout
from django.contrib import messages
from django.conf import settings
from django.contrib.auth.decorators import user_passes_test
from django.core.mail import EmailMessage
from django.core.paginator import Paginator
from django.db import transaction
from django.db.models import Count, IntegerField, Q, Sum
from django.db.models.functions import Coalesce
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, redirect, render
from django.urls import reverse
from django.utils import timezone
from django.views.decorators.http import require_POST

from Administrador.forms import (
    AdminUserCreationForm,
    BannerForm,
    CategoriaForm,
    ProductoForm,
    VarianteProductoFormSet,
)
from Administrador.models import (
    Banner,
    Categoria,
    PedidoNoConcretado,
    Producto,
    VarianteProducto,
)
from Cliente.models import ConsultaContacto, Pedido, RespuestaConsulta, Usuario


def _json_data(request):
    try:
        data = json.loads(request.body)
    except (json.JSONDecodeError, UnicodeDecodeError):
        return None
    return data if isinstance(data, dict) else None


def _es_administrador(user):
    return user.is_authenticated and (user.is_staff or user.is_superuser)


def iniciar_sesion_administrador(request):
    if request.method != 'POST':
        return redirect('/cliente/?acceso=administrador')
    data = _json_data(request)
    if data is None:
        return JsonResponse({'error': 'La solicitud no contiene datos válidos.'}, status=400)
    user = authenticate(
        request,
        username=data.get('username', ''),
        password=data.get('password', ''),
    )
    if user is None or not (user.is_staff or user.is_superuser):
        return JsonResponse({'error': 'Las credenciales no son válidas.'}, status=400)
    login(request, user)
    return JsonResponse(
        {
            'message': 'Inicio de sesión correcto.',
            'redirect_url': reverse('administrador:panel'),
        }
    )


@require_POST
def cerrar_sesion_administrador(request):
    logout(request)
    return JsonResponse({'message': 'Sesión cerrada correctamente.', 'redirect_url': '/cliente/'})


@user_passes_test(_es_administrador, login_url='administrador:login')
def mostrar_panel(request):
    productos_banner = [
        {
            'id': str(producto['id']),
            'sku': producto['sku'],
            'name': producto['nombre'],
            'category': producto['categoria__nombre'] or 'Sin categoría',
        }
        for producto in Producto.objects.values(
            'id', 'sku', 'nombre', 'categoria__nombre'
        )
    ]
    banners = [
        {
            'id': str(banner.pk),
            'name': banner.nombre,
            'description': banner.descripcion,
            'discount': banner.descuento,
            'products': [
                str(product_id)
                for product_id in banner.productos.values_list('pk', flat=True)
            ],
        }
        for banner in Banner.objects.prefetch_related('productos').order_by('pk')
    ]
    now = timezone.now()
    ventas_hoy = Pedido.objects.filter(fecha__date=timezone.localdate()).aggregate(
        total=Sum('total')
    )['total'] or 0
    usuarios_activos = Usuario.objects.filter(
        ultima_actividad__gte=now - timedelta(minutes=5),
        usuario__is_staff=False,
        usuario__is_superuser=False,
    ).count()
    productos_stock_bajo = Producto.objects.annotate(
        stock_calculado=Coalesce(Sum('variantes__stock'), 0, output_field=IntegerField())
    ).filter(stock_calculado__gt=0, stock_calculado__lte=5).count()
    return render(
        request,
        'Administrador/panel.html',
        {
            'banner_catalog': productos_banner,
            'banner_data': banners,
            'ventas_hoy': ventas_hoy,
            'usuarios_activos': usuarios_activos,
            'carritos_activos': Usuario.objects.filter(
                usuario__is_staff=False,
                usuario__is_superuser=False,
                usuario__carrito__items__isnull=False,
            ).distinct().count(),
            'pedidos_pendientes': Pedido.objects.filter(
                estado=Pedido.Estado.PENDIENTE
            ).count(),
            'productos_stock_bajo': productos_stock_bajo,
            'total_productos': Producto.objects.count(),
            'total_clientes': Usuario.objects.filter(
                usuario__is_staff=False,
                usuario__is_superuser=False,
            ).count(),
            'ultimo_pedido': Pedido.objects.order_by('-fecha').first(),
        },
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def mostrar_productos(request):
    if request.GET.get('accion') == 'nuevoProducto':
        return _render_productos(
            request,
            modal_open=True,
            producto_form_mode='create',
        )
    return _render_productos(request)


def _productos_filtrados(request):
    productos = Producto.objects.select_related('categoria').prefetch_related('variantes').annotate(
        stock_calculado=Coalesce(Sum('variantes__stock'), 0, output_field=IntegerField())
    )
    busqueda = request.GET.get('q', '').strip()
    categoria_id = request.GET.get('categoria', '')
    estado = request.GET.get('estado', '')

    if busqueda:
        productos = productos.filter(
            Q(nombre__icontains=busqueda)
            | Q(sku__icontains=busqueda)
            | Q(descripcion__icontains=busqueda)
        )
    if categoria_id.isdigit():
        productos = productos.filter(categoria_id=int(categoria_id))
    if estado == 'en-venta':
        productos = productos.filter(stock_calculado__gt=5)
    elif estado == 'poco-stock':
        productos = productos.filter(stock_calculado__gt=0, stock_calculado__lte=5)
    elif estado == 'agotado':
        productos = productos.filter(stock_calculado=0)
    return productos


def _contexto_productos(productos=None, **extra):
    todos_los_productos = Producto.objects.select_related('categoria').prefetch_related('variantes').annotate(
        stock_calculado=Coalesce(Sum('variantes__stock'), 0, output_field=IntegerField())
    )
    productos_categoria = [
        {
            'id': producto.pk,
            'nombre': producto.nombre,
            'categoria': producto.categoria.nombre if producto.categoria else '',
            'categoria_id': producto.categoria_id,
            'imagen_url': producto.imagen.url if producto.imagen else '',
        }
        for producto in Producto.objects.select_related('categoria')
    ]
    productos = list(productos if productos is not None else todos_los_productos)
    productos_vista = []
    for producto in productos:
        variantes = [
            {
                'id': variante.pk,
                'talle': variante.talle,
                'color': variante.color,
                'stock': variante.stock,
            }
            for variante in producto.variantes.all()
        ]
        variante_seleccionada = next(
            (variante for variante in variantes if variante['stock'] > 0),
            variantes[0] if variantes else None,
        )
        for variante in variantes:
            variante['seleccionada'] = variante is variante_seleccionada
        stock_calculado = producto.stock_calculado
        productos_vista.append({
            'id': producto.pk,
            'sku': producto.sku,
            'nombre': producto.nombre,
            'categoria': producto.categoria.nombre if producto.categoria else '',
            'categoria_id': producto.categoria_id,
            'descripcion': producto.descripcion,
            'precio': producto.precio,
            'precio_mostrar': f'{producto.precio:,.0f}'.replace(',', '.'),
            'stock_calculado': stock_calculado,
            'estado': 'Agotado' if stock_calculado == 0 else (
                'Poco Stock' if stock_calculado <= 5 else 'En Venta'
            ),
            'imagen_url': producto.imagen.url if producto.imagen else '',
            'variantes': variantes,
            'variante_seleccionada': variante_seleccionada,
            'colores': list(dict.fromkeys(
                variante['color'] for variante in variantes if variante['color']
            )),
        })
    categorias = Categoria.objects.annotate(cantidad_productos=Count('productos')).order_by('nombre')
    variantes_formset = extra.pop('variantes_formset', None)
    if variantes_formset is None:
        variantes_formset = VarianteProductoFormSet(prefix='variantes')
    return {
        'productos': productos,
        'productos_vista': productos_vista,
        'todos_los_productos': productos_categoria,
        'categorias': categorias,
        'total_productos': todos_los_productos.count(),
        'stock_total': VarianteProducto.objects.aggregate(total=Sum('stock'))['total'] or 0,
        'productos_poco_stock': todos_los_productos.filter(
            stock_calculado__gt=0, stock_calculado__lte=5
        ).count(),
        'producto_form': extra.pop('producto_form', ProductoForm()),
        'variantes_formset': variantes_formset,
        'categoria_form': extra.pop('categoria_form', CategoriaForm()),
        'busqueda': extra.pop('busqueda', ''),
        'categoria_seleccionada': extra.pop('categoria_seleccionada', ''),
        'estado_seleccionado': extra.pop('estado_seleccionado', ''),
        **extra,
    }


def _render_productos(request, **extra):
    context = _contexto_productos(
        _productos_filtrados(request),
        busqueda=request.GET.get('q', '').strip(),
        categoria_seleccionada=request.GET.get('categoria', ''),
        estado_seleccionado=request.GET.get('estado', ''),
        **extra,
    )
    return render(request, 'Administrador/productos.html', context)


def _guardar_stock_total(producto, stock_deseado):
    variantes = list(producto.variantes.order_by('pk'))
    if not variantes:
        VarianteProducto.objects.create(
            producto=producto,
            talle='Único',
            color='Único',
            stock=stock_deseado,
        )
        return

    diferencia = stock_deseado - sum(variante.stock for variante in variantes)
    if diferencia > 0:
        variantes[0].stock += diferencia
        variantes[0].save(update_fields=['stock'])
    elif diferencia < 0:
        restante = -diferencia
        for variante in variantes:
            reduccion = min(variante.stock, restante)
            if reduccion:
                variante.stock -= reduccion
                variante.save(update_fields=['stock'])
                restante -= reduccion
            if not restante:
                break


def _redirigir_productos_con_filtros(request):
    filtros = {
        nombre: request.POST.get(nombre, '')
        for nombre in ('q', 'estado', 'categoria')
        if request.POST.get(nombre, '')
    }
    url = reverse('administrador:productos')
    return redirect(f'{url}?{urlencode(filtros)}' if filtros else url)


@user_passes_test(_es_administrador, login_url='administrador:login')
def crear_producto(request):
    if request.method != 'POST':
        return redirect('administrador:productos')
    producto = Producto()
    form = ProductoForm(request.POST, request.FILES, instance=producto)
    usa_formset = 'variantes-TOTAL_FORMS' in request.POST
    variantes = (
        VarianteProductoFormSet(request.POST, instance=producto, prefix='variantes')
        if usa_formset else None
    )
    formulario_valido = form.is_valid()
    variantes_validas = variantes.is_valid() if variantes else True
    if formulario_valido and variantes_validas:
        with transaction.atomic():
            producto = form.save()
            if variantes:
                variantes.instance = producto
                variantes.save()
            else:
                _guardar_stock_total(producto, form.cleaned_data.get('stock') or 0)
        messages.success(request, 'El producto se creó correctamente.')
        return redirect('administrador:productos')
    return _render_productos(
        request,
        producto_form=form,
        variantes_formset=variantes or VarianteProductoFormSet(prefix='variantes'),
        producto_form_mode='create',
        producto_action_url=reverse('administrador:producto_crear'),
        modal_open=True,
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def editar_producto(request, producto_id):
    if request.method != 'POST':
        return redirect('administrador:productos')
    producto = get_object_or_404(Producto, pk=producto_id)
    form = ProductoForm(request.POST, request.FILES, instance=producto)
    usa_formset = 'variantes-TOTAL_FORMS' in request.POST
    variantes = (
        VarianteProductoFormSet(request.POST, instance=producto, prefix='variantes')
        if usa_formset else None
    )
    formulario_valido = form.is_valid()
    variantes_validas = variantes.is_valid() if variantes else True
    if formulario_valido and variantes_validas:
        with transaction.atomic():
            producto = form.save()
            if variantes:
                variantes.instance = producto
                variantes.save()
            elif form.cleaned_data.get('stock') is not None:
                _guardar_stock_total(producto, form.cleaned_data['stock'])
        messages.success(request, 'El producto se actualizó correctamente.')
        return redirect('administrador:productos')
    return _render_productos(
        request,
        producto_form=form,
        variantes_formset=variantes or VarianteProductoFormSet(instance=producto, prefix='variantes'),
        producto_form_mode='edit',
        producto_action_url=reverse(
            'administrador:producto_editar', args=[producto.pk]
        ),
        modal_open=True,
        producto_en_edicion=producto,
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def actualizar_stock_producto(request, producto_id):
    if request.method != 'POST':
        return redirect('administrador:productos')

    producto = get_object_or_404(Producto, pk=producto_id)
    variante_id = request.POST.get('variante')
    stock = request.POST.get('stock', '')
    if not stock.isdigit():
        messages.error(request, 'El stock debe ser un número entero igual o mayor que cero.')
        return _redirigir_productos_con_filtros(request)
    if variante_id:
        variante = get_object_or_404(
            VarianteProducto, pk=variante_id, producto=producto
        )
        creada = False
    else:
        talle = request.POST.get('talle', '').strip() or 'Único'
        variante, creada = VarianteProducto.objects.get_or_create(
            producto=producto,
            talle=talle,
            color='Único',
            defaults={'stock': int(stock)},
        )
    if not creada:
        variante.stock = int(stock)
        variante.save(update_fields=['stock'])
    messages.success(request, 'El stock de la variante se actualizó correctamente.')
    return _redirigir_productos_con_filtros(request)


@user_passes_test(_es_administrador, login_url='administrador:login')
def eliminar_producto(request, producto_id):
    producto = get_object_or_404(
        Producto.objects.select_related('categoria').prefetch_related('variantes'),
        pk=producto_id,
    )
    if request.method == 'POST':
        producto.delete()
        messages.success(request, 'El producto se eliminó correctamente.')
        return redirect('administrador:productos')
    return _render_productos(request, modal='eliminar-producto', producto_a_eliminar=producto)


@user_passes_test(_es_administrador, login_url='administrador:login')
def crear_categoria(request):
    if request.method != 'POST':
        return redirect('administrador:productos')
    form = CategoriaForm(request.POST)
    if form.is_valid():
        with transaction.atomic():
            categoria = form.save()
            Producto.objects.filter(
                pk__in=form.cleaned_data['productos'].values_list('pk', flat=True)
            ).update(categoria=categoria)
        messages.success(request, 'La categoría se creó correctamente.')
        return redirect('administrador:productos')
    return _render_productos(
        request,
        categoria_form=form,
        categoria_form_mode='create',
        categoria_action_url=reverse('administrador:categoria_crear'),
        modal_open=True,
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def editar_categoria(request, categoria_id):
    if request.method != 'POST':
        return redirect('administrador:productos')
    categoria = get_object_or_404(Categoria, pk=categoria_id)
    form = CategoriaForm(request.POST, instance=categoria)
    if form.is_valid():
        with transaction.atomic():
            categoria = form.save()
            productos_seleccionados = form.cleaned_data['productos'].values_list(
                'pk', flat=True
            )
            Producto.objects.filter(categoria=categoria).exclude(
                pk__in=productos_seleccionados
            ).update(categoria=None)
            Producto.objects.filter(pk__in=productos_seleccionados).update(
                categoria=categoria
            )
        messages.success(request, 'La categoría se actualizó correctamente.')
        return redirect('administrador:productos')
    return _render_productos(
        request,
        categoria_form=form,
        categoria_form_mode='edit',
        categoria_action_url=reverse(
            'administrador:categoria_editar', args=[categoria.pk]
        ),
        modal_open=True,
        categoria_en_edicion=categoria,
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def eliminar_categoria(request, categoria_id):
    categoria = get_object_or_404(
        Categoria.objects.annotate(cantidad_productos=Count('productos')),
        pk=categoria_id,
    )
    if request.method == 'POST':
        categoria.delete()
        messages.success(request, 'La categoría se eliminó; sus productos siguen en el catálogo sin categoría.')
        return redirect('administrador:productos')
    return _render_productos(request, modal='eliminar-categoria', categoria_a_eliminar=categoria)


@user_passes_test(_es_administrador, login_url='administrador:login')
def mostrar_usuarios(request):
    usuarios_reales = Usuario.objects.select_related('usuario').prefetch_related(
        'usuario__carrito__items__variante__producto'
    ).filter(usuario__is_staff=False, usuario__is_superuser=False)
    perfiles = list(usuarios_reales)
    carritos_con_items = [
        perfil.usuario.carrito.items.all()
        for perfil in perfiles
        if perfil.usuario.carrito.items.exists()
    ]
    return render(
        request,
        'Administrador/usuarios.html',
        {
            'usuarios_reales': perfiles,
            'carritos_activos': len(carritos_con_items),
            'valor_carritos': sum(
                item.subtotal()
                for carrito_items in carritos_con_items
                for item in carrito_items
            ),
        },
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def crear_usuario(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Método no permitido.'}, status=405)
    form = AdminUserCreationForm(request.POST)
    if not form.is_valid():
        return JsonResponse(
            {'error': '; '.join(
                error
                for errors in form.errors.values()
                for error in errors
            )},
            status=400,
        )
    with transaction.atomic():
        usuario = form.save()
    return JsonResponse(
        {
            'id': str(usuario.pk),
            'name': usuario.get_full_name() or usuario.username,
            'email': usuario.email,
        },
        status=201,
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def eliminar_usuario(request, usuario_id):
    if request.method != 'POST':
        return JsonResponse({'error': 'Método no permitido.'}, status=405)
    user_model = get_user_model()
    usuario = get_object_or_404(
        user_model,
        pk=usuario_id,
        is_staff=False,
        is_superuser=False,
    )
    usuario.delete()
    return JsonResponse({'ok': True})


def _banner_error(form):
    return '; '.join(
        error for errors in form.errors.values() for error in errors
    )


def _banner_data(banner):
    return {
        'id': str(banner.pk),
        'name': banner.nombre,
        'description': banner.descripcion,
        'discount': banner.descuento,
        'products': [
            str(product_id)
            for product_id in banner.productos.values_list('pk', flat=True)
        ],
    }


@user_passes_test(_es_administrador, login_url='administrador:login')
def crear_banner(request):
    if request.method != 'POST':
        return JsonResponse({'error': 'Método no permitido.'}, status=405)
    form = BannerForm(request.POST)
    if not form.is_valid():
        return JsonResponse({'error': _banner_error(form)}, status=400)
    banner = form.save()
    return JsonResponse({'banner': _banner_data(banner)}, status=201)


@user_passes_test(_es_administrador, login_url='administrador:login')
def editar_banner(request, banner_id):
    if request.method != 'POST':
        return JsonResponse({'error': 'Método no permitido.'}, status=405)
    banner = get_object_or_404(Banner, pk=banner_id)
    form = BannerForm(request.POST, instance=banner)
    if not form.is_valid():
        return JsonResponse({'error': _banner_error(form)}, status=400)
    banner = form.save()
    return JsonResponse({'banner': _banner_data(banner)})


@user_passes_test(_es_administrador, login_url='administrador:login')
def eliminar_banner(request, banner_id):
    if request.method != 'POST':
        return JsonResponse({'error': 'Método no permitido.'}, status=405)
    banner = get_object_or_404(Banner, pk=banner_id)
    banner.delete()
    return JsonResponse({'ok': True})

@user_passes_test(_es_administrador, login_url='administrador:login')
def mostrar_pedidos(request):

    productos_banner = [
        {
            'id': producto['sku'],
            'name': producto['nombre'],
            'category': producto['categoria__nombre'] or 'Sin categoría',
        }
        for producto in Producto.objects.values('sku', 'nombre', 'categoria__nombre')
    ]

    pedidos = Pedido.objects.prefetch_related('detalles').all()
    incidentes = PedidoNoConcretado.objects.prefetch_related(
            'items',
            'recuperaciones',
        ).all()
    hoy = timezone.localdate()
    pedidos_hoy = Pedido.objects.filter(fecha__date=hoy)
    context = {
        'pedido': pedidos,
        'incidentes': incidentes,
        'pedidos_hoy': pedidos_hoy.count(),
        'ventas_hoy': pedidos_hoy.aggregate(total=Sum('total'))['total'] or 0,
        'banner_catalog': productos_banner,
    }
    return render(request, 'Administrador/pedidos.html', context=context)


@user_passes_test(_es_administrador, login_url='administrador:login')
@require_POST
def actualizar_estado_pedido(request, pedido_id):
    pedido = get_object_or_404(Pedido, pk=pedido_id)
    estado = request.POST.get('estado')
    if estado == Pedido.Estado.ENVIADO and pedido.estado == Pedido.Estado.PENDIENTE:
        pedido.despachar()
    elif estado == Pedido.Estado.ENTREGADO and pedido.estado == Pedido.Estado.ENVIADO:
        pedido.marcar_entregado()
    else:
        return JsonResponse(
            {'error': 'El cambio de estado solicitado no es válido.'},
            status=400,
        )
    return JsonResponse(
        {
            'estado': pedido.estado,
            'estado_display': pedido.get_estado_display(),
        }
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
def mostrar_consultas(request):
    consultas = ConsultaContacto.objects.prefetch_related('respuestas').order_by('-fecha', '-pk')
    page_obj = Paginator(consultas, 5).get_page(request.GET.get('page'))
    return render(
        request,
        'Administrador/includes/consultas/Administrador_respuestas.html',
        {
            'page_obj': page_obj,
            'total_consultas': consultas.count(),
            'sin_leer': consultas.filter(leido=False).count(),
        },
    )


@user_passes_test(_es_administrador, login_url='administrador:login')
@require_POST
def marcar_consulta_leida(request, consulta_id):
    get_object_or_404(ConsultaContacto, pk=consulta_id)
    ConsultaContacto.objects.filter(pk=consulta_id).update(leido=True)
    pagina = request.POST.get('page', '1')
    return redirect(f"{reverse('administrador:consultas')}?{urlencode({'page': pagina})}")


# ---------- Cuenta de un cliente: datos, pedidos y mensajes ----------
@user_passes_test(_es_administrador, login_url='administrador:login')
def mostrar_detalle_usuario(request, usuario_id):
    cliente = get_object_or_404(
        get_user_model().objects.select_related('perfil'),
        pk=usuario_id,
        is_staff=False,
        is_superuser=False,
    )
    perfil = cliente.perfil
    pedidos = list(cliente.mis_pedidos.prefetch_related('detalles'))
    # Las consultas del formulario de contacto no guardan quién las escribió: se asocian por correo.
    if cliente.email:
        consultas = ConsultaContacto.objects.filter(email__iexact=cliente.email).prefetch_related('respuestas').order_by('-fecha', '-pk')
    else:
        consultas = ConsultaContacto.objects.none()
    carrito = perfil.carrito_actual()
    items_carrito = list(carrito.items.select_related('variante__producto')) if carrito else []
    pedidos_validos = [pedido for pedido in pedidos if pedido.estado != Pedido.Estado.CANCELADO]
    return render(
        request,
        'Administrador/includes/usuarios/Administrador_usuario_detalle.html',
        {
            'cliente': cliente,
            'perfil': perfil,
            'pedidos': pedidos,
            'consultas': consultas,
            'items_carrito': items_carrito,
            'total_carrito': sum(item.subtotal() for item in items_carrito),
            'intentos': cliente.intentos_no_concretados.all()[:10],
            'gasto_total': sum(pedido.total for pedido in pedidos_validos),
            'cantidad_respuestas': sum(len(consulta.respuestas.all()) for consulta in consultas),
        },
    )


def _enviar_correo_respuesta(request, respuesta):
    """Le manda la respuesta al correo de quien escribió. Si falla, igual queda guardada."""
    consulta = respuesta.consulta
    try:
        EmailMessage(
            subject='Moon Shop: respuesta a tu consulta',
            body=(
                f'Hola {consulta.nombre},\n\n'
                f'{respuesta.mensaje}\n\n'
                '---\n'
                f'Tu consulta: {consulta.mensaje}\n\n'
                'Moon Shop'
            ),
            to=[consulta.email],
            reply_to=[settings.EMAIL_CONSULTAS],
        ).send()
    except Exception:
        return False
    return True


@user_passes_test(_es_administrador, login_url='administrador:login')
@require_POST
def responder_consulta(request, consulta_id):
    consulta = get_object_or_404(ConsultaContacto, pk=consulta_id)
    pagina = request.POST.get('page', '1')
    destino = f"{reverse('administrador:consultas')}?{urlencode({'page': pagina})}"
    mensaje = request.POST.get('mensaje', '').strip()
    if not mensaje:
        messages.error(request, 'Escribí un mensaje antes de enviarlo.')
        return redirect(destino)
    if len(mensaje) > 1000:
        messages.error(request, 'El mensaje puede tener hasta 1000 caracteres.')
        return redirect(destino)
    respuesta = RespuestaConsulta.objects.create(consulta=consulta, autor=request.user, mensaje=mensaje)
    ConsultaContacto.objects.filter(pk=consulta.pk).update(leido=True)
    if _enviar_correo_respuesta(request, respuesta):
        messages.success(request, f'Respuesta enviada a {consulta.nombre} ({consulta.email}).')
    else:
        messages.success(
            request,
            f'La respuesta quedó guardada, pero no se pudo enviar el correo a {consulta.email}.',
        )
    return redirect(destino)