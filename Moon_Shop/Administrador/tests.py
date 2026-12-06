import json
import re
from tempfile import TemporaryDirectory

from django.contrib.auth import get_user_model
from django.core import mail
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import Client, TestCase, override_settings
from django.urls import reverse

from Administrador.forms import (
    BannerForm,
    CategoriaForm,
    ProductoForm,
    RecuperacionPedidoForm,
)
from Administrador.models import Banner, Categoria, Producto, VarianteProducto
from Cliente.models import ConsultaContacto, Pedido, RespuestaConsulta, Usuario


class AdministradorAutenticacionTests(TestCase):
    def test_staff_inicia_sesion_con_el_usuario_nativo_de_django(self):
        user = get_user_model().objects.create_user(
            username='admin@example.com',
            password='Admin-Password-482!',
            is_staff=True,
        )

        response = self.client.post(
            reverse('administrador:login'),
            data=json.dumps({
                'username': user.username,
                'password': 'Admin-Password-482!',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.client.session['_auth_user_id'],
            str(user.pk),
        )
        self.assertEqual(self.client.get('/admin/').status_code, 200)

    def test_usuario_normal_no_puede_iniciar_sesion_ni_entrar_al_panel(self):
        user = get_user_model().objects.create_user(
            username='cliente@example.com',
            password='Client-Password-482!',
        )
        response = self.client.post(
            reverse('administrador:login'),
            data=json.dumps({
                'username': user.username,
                'password': 'Client-Password-482!',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            response.json()['error'],
            'Las credenciales no son válidas.',
        )
        self.client.force_login(user)
        private_response = self.client.get(reverse('administrador:panel'))
        self.assertEqual(private_response.status_code, 302)
        self.assertEqual(
            private_response.url.split('?')[0],
            reverse('administrador:login'),
        )

    def test_superusuario_sin_is_staff_puede_acceder(self):
        user = get_user_model().objects.create_user(
            username='superuser@example.com',
            password='Superuser-Password-482!',
            is_staff=False,
            is_superuser=True,
        )

        response = self.client.post(
            reverse('administrador:login'),
            data=json.dumps({
                'username': user.username,
                'password': 'Superuser-Password-482!',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            self.client.get(reverse('administrador:panel')).status_code,
            200,
        )


class AdministracionProductosTests(TestCase):
    def setUp(self):
        admin = get_user_model().objects.create_user(
            username='admin@example.com',
            email='admin@example.com',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.client.force_login(admin)
        self.categoria = Categoria.objects.create(nombre='Vestidos')
        self.producto = Producto.objects.create(
            sku='1001',
            nombre='Vestido de prueba',
            categoria=self.categoria,
            precio='25000.00',
        )
        self.variante = VarianteProducto.objects.create(
            producto=self.producto,
            talle='M',
            color='Negro',
            stock=3,
        )

    def test_formulario_producto_rechaza_precio_negativo(self):
        form = ProductoForm(
            data={
                'sku': '1001',
                'nombre': 'Vestido de prueba',
                'categoria': self.categoria.pk,
                'precio': '-1',
                'descripcion': '',
                'stock': '3',
            },
            instance=self.producto,
        )

        self.assertFalse(form.is_valid())
        self.assertIn('precio', form.errors)

    def test_formulario_categoria_precarga_productos_al_editar(self):
        form = CategoriaForm(instance=self.categoria)

        self.assertIn(
            self.producto,
            list(form.fields['productos'].initial),
        )

    def test_inicio_redirige_al_panel_administrativo(self):
        respuesta = self.client.get('/')

        self.assertRedirects(respuesta, reverse('administrador:panel'))

    def test_panel_usa_los_modales_de_autenticacion_compartidos(self):
        respuesta = self.client.get(reverse('administrador:panel'))

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'data-auth-step="cliente"')
        self.assertContains(respuesta, 'data-auth-step="crear"')
        self.assertNotContains(respuesta, 'id="moon-login-message"')
        self.assertContains(
            respuesta,
            f'href="{reverse("terminos_condiciones")}"',
        )
        self.assertContains(
            respuesta,
            f'href="{reverse("politica_privacidad")}"',
        )

    def test_lista_catalogo_desde_base_de_datos(self):
        respuesta = self.client.get(reverse('administrador:productos'))

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'Vestido de prueba')
        self.assertContains(respuesta, '1001')
        self.assertContains(respuesta, 'id="view-productos"')
        self.assertContains(respuesta, 'class="flex flex-col w-full"')
        self.assertContains(respuesta, 'id="category-list"')
        self.assertContains(respuesta, 'id="productFilters"')
        self.assertContains(respuesta, f'data-variant-stock="{self.variante.stock}"')
        self.assertNotContains(respuesta, 'data-demo-product')
        self.assertNotContains(respuesta, 'Vestido Midi Luna de Seda')
        self.assertContains(respuesta, 'data-sizes-list')
        self.assertContains(
            respuesta,
            f'href="{reverse("administrador:producto_eliminar", args=[self.producto.pk])}"',
        )

    def test_lista_vacia_no_muestra_productos_de_ejemplo(self):
        Producto.objects.all().delete()
        respuesta = self.client.get(reverse('administrador:productos'))

        self.assertContains(respuesta, 'Todavía no hay productos en el catálogo.')
        self.assertNotContains(respuesta, 'Vestido Midi Luna de Seda')

    def test_un_mismo_formulario_modal_permite_crear_y_editar(self):
        crear = self.client.get(reverse('administrador:producto_crear'))
        editar = self.client.get(
            reverse('administrador:producto_editar', args=[self.producto.pk])
        )

        self.assertRedirects(crear, reverse('administrador:productos'))
        self.assertRedirects(editar, reverse('administrador:productos'))
        respuesta = self.client.get(reverse('administrador:productos'))
        self.assertContains(respuesta, 'id="productForm"')
        self.assertContains(respuesta, 'data-on-click="openProductModal" data-arg="new"')
        self.assertContains(respuesta, f'data-arg="{self.producto.pk}"')
        self.assertContains(respuesta, f'data-variant-id="{self.variante.pk}"')
        self.assertContains(respuesta, 'enctype="multipart/form-data"')
        self.assertEqual(respuesta.context['variantes_formset'].total_form_count(), 1)
        self.assertContains(respuesta, 'name="stock"')
        self.assertContains(respuesta, 'name="estado"')

    def test_atajo_existente_redirige_al_formulario_de_creacion(self):
        respuesta = self.client.get(
            reverse('administrador:productos'),
            {'accion': 'nuevoProducto'},
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'data-open="true"')

    def test_filtros_de_busqueda_y_estado(self):
        respuesta = self.client.get(
            reverse('administrador:productos'),
            {'q': 'Vestido', 'estado': 'poco-stock', 'categoria': self.categoria.pk},
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'Vestido de prueba')
        self.assertEqual(respuesta.context['busqueda'], 'Vestido')
        self.assertEqual(respuesta.context['estado_seleccionado'], 'poco-stock')


    def test_modal_categoria_incluye_productos_que_no_muestra_el_filtro(self):
        respuesta = self.client.get(
            reverse('administrador:productos'),
            {'q': 'sin-coincidencias'},
        )

        self.assertNotContains(respuesta, 'data-product-id="1"')
        self.assertContains(
            respuesta,
            f'name="productos" type="checkbox" value="{self.producto.pk}"',
        )

    def test_crear_producto_y_variante(self):
        respuesta = self.client.post(
            reverse('administrador:producto_crear'),
            {
                'sku': '1010',
                'nombre': 'Top nuevo',
                'categoria': self.categoria.pk,
                'precio': '12500.00',
                'descripcion': 'Descripción de prueba',
                'variantes-TOTAL_FORMS': '1',
                'variantes-INITIAL_FORMS': '0',
                'variantes-MIN_NUM_FORMS': '0',
                'variantes-MAX_NUM_FORMS': '1000',
                'variantes-0-talle': 'Único',
                'variantes-0-color': 'Negro',
                'variantes-0-stock': '4',
            },
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        producto = Producto.objects.get(sku='1010')
        self.assertEqual(producto.variantes.get().stock, 4)

    def test_editar_producto_y_stock_de_variante(self):
        respuesta = self.client.post(
            reverse('administrador:producto_editar', args=[self.producto.pk]),
            {
                'sku': self.producto.sku,
                'nombre': 'Vestido actualizado',
                'categoria': self.categoria.pk,
                'precio': '30000.00',
                'descripcion': '',
                'variantes-TOTAL_FORMS': '2',
                'variantes-INITIAL_FORMS': '1',
                'variantes-MIN_NUM_FORMS': '0',
                'variantes-MAX_NUM_FORMS': '1000',
                'variantes-0-id': self.variante.pk,
                'variantes-0-producto': self.producto.pk,
                'variantes-0-talle': 'M',
                'variantes-0-color': 'Negro',
                'variantes-0-stock': '7',
                'variantes-1-producto': self.producto.pk,
                'variantes-1-talle': '',
                'variantes-1-color': '',
                'variantes-1-stock': '',
            },
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        self.producto.refresh_from_db()
        self.variante.refresh_from_db()
        self.assertEqual(self.producto.nombre, 'Vestido actualizado')
        self.assertEqual(self.variante.stock, 7)

    def test_editar_producto_con_fila_de_variante_vacia(self):
        respuesta = self.client.post(
            reverse('administrador:producto_editar', args=[self.producto.pk]),
            {
                'sku': self.producto.sku,
                'nombre': 'Producto editado',
                'categoria': self.categoria.pk,
                'precio': '30000.00',
                'descripcion': '',
                'variantes-TOTAL_FORMS': '1',
                'variantes-INITIAL_FORMS': '0',
                'variantes-MIN_NUM_FORMS': '0',
                'variantes-MAX_NUM_FORMS': '1000',
                'variantes-0-talle': '',
                'variantes-0-color': '',
                'variantes-0-stock': '0',
            },
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        self.producto.refresh_from_db()
        self.assertEqual(self.producto.nombre, 'Producto editado')
        self.assertEqual(self.producto.variantes.count(), 1)

    def test_sku_solo_acepta_digitos(self):
        respuesta = self.client.post(
            reverse('administrador:producto_editar', args=[self.producto.pk]),
            {
                'sku': 'SKU-LETRAS',
                'nombre': self.producto.nombre,
                'categoria': self.categoria.pk,
                'precio': self.producto.precio,
                'descripcion': '',
            },
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, 'El SKU solo puede contener números.')
        self.producto.refresh_from_db()
        self.assertEqual(self.producto.sku, '1001')

    def test_editar_producto_permite_quitar_imagen(self):
        imagen_png = bytes.fromhex(
            '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c489'
            '0000000b49444154789c636000020000050001a5f645400000000049454e44ae426082'
        )
        with TemporaryDirectory() as media_root, override_settings(MEDIA_ROOT=media_root):
            self.producto.imagen.save(
                'producto.png',
                SimpleUploadedFile('producto.png', imagen_png, content_type='image/png'),
            )
            form = ProductoForm(
                data={
                    'sku': self.producto.sku,
                    'nombre': self.producto.nombre,
                    'categoria': self.categoria.pk,
                    'precio': self.producto.precio,
                    'descripcion': '',
                    'stock': self.variante.stock,
                    'estado': 'Poco Stock',
                    'clear_imagen': 'on',
                },
                instance=self.producto,
            )

            self.assertTrue(form.is_valid(), form.errors)
            self.assertTrue(form.cleaned_data['clear_imagen'])
            self.assertIsNone(form.cleaned_data['imagen'])
            form.save()
            self.producto.refresh_from_db()

            self.assertFalse(self.producto.imagen)

    def test_crear_producto_con_stock_total_desde_formulario_original(self):
        respuesta = self.client.post(
            reverse('administrador:producto_crear'),
            {
                'sku': '1011',
                'nombre': 'Top con stock',
                'categoria': self.categoria.pk,
                'precio': '12500',
                'descripcion': '',
                'stock': '12',
                'estado': 'En Venta',
            },
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        producto = Producto.objects.get(sku='1011')
        variante = producto.variantes.get()
        self.assertEqual((variante.talle, variante.color, variante.stock), ('Único', 'Único', 12))

    def test_actualizar_stock_de_variante_desde_control_del_catalogo(self):
        respuesta = self.client.post(
            reverse('administrador:producto_stock', args=[self.producto.pk]),
            {
                'variante': self.variante.pk,
                'stock': '9',
                'q': 'Vestido',
                'estado': 'en-venta',
                'categoria': self.categoria.pk,
            },
        )

        self.assertRedirects(
            respuesta,
            f"{reverse('administrador:productos')}?q=Vestido&estado=en-venta&categoria={self.categoria.pk}",
        )
        self.variante.refresh_from_db()
        self.assertEqual(self.variante.stock, 9)

    def test_actualizar_stock_requiere_token_csrf_y_acepta_el_token_del_formulario(self):
        cliente_csrf = Client(enforce_csrf_checks=True)
        admin = get_user_model().objects.create_user(
            username='csrf-admin@example.com',
            password='Admin-Password-482!',
            is_staff=True,
        )
        cliente_csrf.force_login(admin)
        respuesta = cliente_csrf.get(reverse('administrador:productos'))
        coincidencia = re.search(
            rb'name="csrfmiddlewaretoken" value="([^"]+)"',
            respuesta.content,
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertIsNotNone(coincidencia)
        token = coincidencia.group(1).decode()
        url = reverse('administrador:producto_stock', args=[self.producto.pk])

        rechazada = cliente_csrf.post(
            url,
            {'variante': self.variante.pk, 'stock': '9'},
        )

        self.assertEqual(rechazada.status_code, 403)
        self.variante.refresh_from_db()
        self.assertEqual(self.variante.stock, 3)

        aceptada = cliente_csrf.post(
            url,
            {
                'csrfmiddlewaretoken': token,
                'variante': self.variante.pk,
                'stock': '9',
            },
        )

        self.assertRedirects(aceptada, reverse('administrador:productos'))
        self.variante.refresh_from_db()
        self.assertEqual(self.variante.stock, 9)

    def test_actualizar_stock_de_talle_nuevo_desde_control_del_catalogo(self):
        respuesta = self.client.post(
            reverse('administrador:producto_stock', args=[self.producto.pk]),
            {'talle': 'XL', 'stock': '4'},
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        variante = self.producto.variantes.get(talle='XL', color='Único')
        self.assertEqual(variante.stock, 4)

    def test_actualizar_stock_sin_variante_ni_talle_reutiliza_variante_unica(self):
        producto = Producto.objects.create(
            sku='UNI-001',
            nombre='Producto único',
            categoria=self.categoria,
            precio='1000.00',
        )
        variante = VarianteProducto.objects.create(
            producto=producto,
            talle='Único',
            color='Único',
            stock=2,
        )

        respuesta = self.client.post(
            reverse('administrador:producto_stock', args=[producto.pk]),
            {'stock': '5'},
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        self.assertEqual(producto.variantes.count(), 1)
        variante.refresh_from_db()
        self.assertEqual(variante.stock, 5)

    def test_eliminar_producto_solo_despues_de_confirmacion(self):
        url = reverse('administrador:producto_eliminar', args=[self.producto.pk])

        confirmacion = self.client.get(url)
        self.assertEqual(confirmacion.status_code, 200)
        self.assertContains(confirmacion, 'id="modal-delete"')
        self.assertContains(confirmacion, 'Eliminar producto')
        respuesta = self.client.post(url)

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        self.assertFalse(Producto.objects.filter(pk=self.producto.pk).exists())
        self.assertFalse(VarianteProducto.objects.filter(pk=self.variante.pk).exists())

    def test_eliminar_categoria_conserva_productos_sin_categoria(self):
        url = reverse('administrador:categoria_eliminar', args=[self.categoria.pk])

        confirmacion = self.client.get(url)
        self.assertContains(confirmacion, 'id="modal-delete"')
        self.assertContains(confirmacion, 'Sus 1 producto se conservará')
        respuesta = self.client.post(url)

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        self.producto.refresh_from_db()
        self.assertIsNone(self.producto.categoria)

    def test_crear_y_editar_categoria(self):
        crear = self.client.post(
            reverse('administrador:categoria_crear'),
            {'nombre': 'Camisas'},
        )
        self.assertRedirects(crear, reverse('administrador:productos'))
        categoria = Categoria.objects.get(nombre='Camisas')

        editar = self.client.post(
            reverse('administrador:categoria_editar', args=[categoria.pk]),
            {'nombre': 'Blusas'},
        )
        self.assertRedirects(editar, reverse('administrador:productos'))
        self.assertTrue(Categoria.objects.filter(pk=categoria.pk, nombre='Blusas').exists())

    def test_crear_categoria_asigna_productos_seleccionados(self):
        respuesta = self.client.post(
            reverse('administrador:categoria_crear'),
            {'nombre': 'Camisas', 'productos': [self.producto.pk]},
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        categoria = Categoria.objects.get(nombre='Camisas')
        self.producto.refresh_from_db()
        self.assertEqual(self.producto.categoria, categoria)

    def test_editar_categoria_sincroniza_productos_seleccionados(self):
        otra_categoria = Categoria.objects.create(nombre='Blusas')
        otro_producto = Producto.objects.create(
            sku='1002',
            nombre='Blusa de prueba',
            categoria=otra_categoria,
            precio='18000.00',
        )

        respuesta = self.client.post(
            reverse('administrador:categoria_editar', args=[self.categoria.pk]),
            {'nombre': self.categoria.nombre, 'productos': [otro_producto.pk]},
        )

        self.assertRedirects(respuesta, reverse('administrador:productos'))
        self.producto.refresh_from_db()
        otro_producto.refresh_from_db()
        self.assertIsNone(self.producto.categoria)
        self.assertEqual(otro_producto.categoria, self.categoria)


class AdministracionPedidosTests(TestCase):
    def setUp(self):
        admin = get_user_model().objects.create_user(
            username='pedidos-admin',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.client.force_login(admin)
        self.pedido = Pedido.objects.create(
            cliente_nombre='Cliente de prueba',
            cliente_email='cliente@example.com',
            direccion_envio='Calle 123',
        )

    def test_pedido_cambia_a_enviado_y_persiste_fecha(self):
        response = self.client.post(
            reverse('administrador:pedido_estado', args=[self.pedido.pk]),
            {'estado': Pedido.Estado.ENVIADO},
        )

        self.assertEqual(response.status_code, 200)
        self.pedido.refresh_from_db()
        self.assertEqual(self.pedido.estado, Pedido.Estado.ENVIADO)
        self.assertIsNotNone(self.pedido.fecha_envio)

    def test_pedido_no_puede_marcarse_entregado_sin_ser_enviado(self):
        response = self.client.post(
            reverse('administrador:pedido_estado', args=[self.pedido.pk]),
            {'estado': Pedido.Estado.ENTREGADO},
        )

        self.assertEqual(response.status_code, 400)
        self.pedido.refresh_from_db()
        self.assertEqual(self.pedido.estado, Pedido.Estado.PENDIENTE)


class AdministracionUsuariosYBannersTests(TestCase):
    def setUp(self):
        admin = get_user_model().objects.create_user(
            username='admin@example.com',
            email='admin@example.com',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.client.force_login(admin)
        self.producto = Producto.objects.create(
            sku='2001',
            nombre='Producto para banner',
            precio='1500.00',
        )

    def test_crear_usuario_persiste_cuenta_perfil_y_carrito(self):
        response = self.client.post(
            reverse('administrador:usuario_crear'),
            {
                'nombre': 'Martina López',
                'correo': 'Martina@correo.com',
                'password': 'Safe-Password-482!',
                'confirmar_password': 'Safe-Password-482!',
            },
        )

        self.assertEqual(response.status_code, 201)
        user = get_user_model().objects.get(email='martina@correo.com')
        self.assertTrue(user.check_password('Safe-Password-482!'))
        self.assertFalse(user.is_staff)
        self.assertFalse(user.is_superuser)
        self.assertTrue(Usuario.objects.filter(usuario=user).exists())
        self.assertTrue(hasattr(user, 'carrito'))
        self.assertContains(
            self.client.get(reverse('administrador:usuarios')),
            'martina@correo.com',
        )

    def test_crear_usuario_rechaza_correo_duplicado_y_password_invalida(self):
        get_user_model().objects.create_user(
            username='existing@example.com',
            email='existing@example.com',
            password='Original-Password-482!',
        )

        duplicate = self.client.post(
            reverse('administrador:usuario_crear'),
            {
                'nombre': 'Otra Persona',
                'correo': 'EXISTING@example.com',
                'password': 'Safe-Password-482!',
                'confirmar_password': 'Safe-Password-482!',
            },
        )
        mismatch = self.client.post(
            reverse('administrador:usuario_crear'),
            {
                'nombre': 'Otra Persona',
                'correo': 'otra@example.com',
                'password': 'Safe-Password-482!',
                'confirmar_password': 'Different-Password-482!',
            },
        )

        self.assertEqual(duplicate.status_code, 400)
        self.assertIn('Ya existe una cuenta', duplicate.json()['error'])
        self.assertEqual(mismatch.status_code, 400)
        self.assertIn('no coinciden', mismatch.json()['error'])
        self.assertFalse(
            get_user_model().objects.filter(email='otra@example.com').exists()
        )

    def test_eliminar_usuario_persiste_y_no_permite_metodo_get(self):
        user = get_user_model().objects.create_user(
            username='remove@example.com',
            email='remove@example.com',
            password='Safe-Password-482!',
        )

        get_response = self.client.get(
            reverse('administrador:usuario_eliminar', args=[user.pk])
        )
        delete_response = self.client.post(
            reverse('administrador:usuario_eliminar', args=[user.pk])
        )

        self.assertEqual(get_response.status_code, 405)
        self.assertEqual(delete_response.status_code, 200)
        self.assertFalse(get_user_model().objects.filter(pk=user.pk).exists())
        self.assertFalse(Usuario.objects.filter(usuario_id=user.pk).exists())

    def test_crud_banner_persiste_en_base_de_datos_y_catalogo(self):
        create_response = self.client.post(
            reverse('administrador:banner_crear'),
            {
                'nombre': 'Temporada',
                'descripcion': 'Descuento especial',
                'descuento': '15',
                'activo': 'on',
                'productos': [self.producto.pk],
            },
        )

        self.assertEqual(create_response.status_code, 201)
        banner_id = int(create_response.json()['banner']['id'])
        banner = Banner.objects.get(pk=banner_id)
        self.assertEqual(list(banner.productos.all()), [self.producto])
        self.assertContains(self.client.get(reverse('administrador:panel')), 'Temporada')

        update_response = self.client.post(
            reverse('administrador:banner_editar', args=[banner.pk]),
            {
                'nombre': 'Temporada actualizada',
                'descripcion': '',
                'descuento': '0',
                'activo': 'on',
                'productos': [self.producto.pk],
            },
        )
        self.assertEqual(update_response.status_code, 200)
        banner.refresh_from_db()
        self.assertEqual(banner.nombre, 'Temporada actualizada')

        delete_response = self.client.post(
            reverse('administrador:banner_eliminar', args=[banner.pk])
        )
        self.assertEqual(delete_response.status_code, 200)
        self.assertFalse(Banner.objects.filter(pk=banner.pk).exists())

    def test_banner_rechaza_nombre_duplicado(self):
        Banner.objects.create(nombre='Temporada')
        response = self.client.post(
            reverse('administrador:banner_crear'),
            {
                'nombre': 'temporada',
                'descuento': '0',
                'activo': 'on',
                'productos': [self.producto.pk],
            },
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('Ya existe un banner', response.json()['error'])



class AdministracionRespuestasYCuentasTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.admin = user_model.objects.create_user(
            username='respuestas-admin',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.cliente_user = user_model.objects.create_user(
            username='respuestas-cliente',
            email='respuestas-cliente@example.com',
            password='Cliente-Password-482!',
        )
        self.consulta = ConsultaContacto.objects.create(
            nombre='Cliente Respuestas',
            email='respuestas-cliente@example.com',
            mensaje='Hola, ¿tienen talle L?',
        )
        self.pedido = Pedido.objects.create(
            usuario=self.cliente_user,
            cliente_nombre='Cliente Respuestas',
            cliente_email='respuestas-cliente@example.com',
            direccion_envio='Calle 123',
        )

    def test_consultas_muestra_el_boton_que_abre_la_ventanita_de_respuesta(self):
        self.client.force_login(self.admin)

        respuesta = self.client.get(reverse('administrador:consultas'))

        self.assertContains(respuesta, f'responder-consulta-{self.consulta.pk}')
        self.assertContains(
            respuesta,
            reverse('administrador:consulta_responder', args=[self.consulta.pk]),
        )
        self.assertNotContains(respuesta, 'mailto:')

    def test_responder_consulta_guarda_envia_correo_y_el_cliente_la_ve_en_su_perfil(self):
        self.client.force_login(self.admin)
        respuesta = self.client.post(
            reverse('administrador:consulta_responder', args=[self.consulta.pk]),
            {'mensaje': 'Sí, tenemos talle L.', 'page': '1'},
        )

        self.assertRedirects(respuesta, reverse('administrador:consultas') + '?page=1')
        guardada = RespuestaConsulta.objects.get(consulta=self.consulta)
        self.assertEqual(guardada.autor, self.admin)
        self.assertFalse(guardada.leida)
        self.consulta.refresh_from_db()
        self.assertTrue(self.consulta.leido)
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['respuestas-cliente@example.com'])
        self.assertIn('Sí, tenemos talle L.', mail.outbox[0].body)

        self.client.force_login(self.cliente_user)
        perfil = self.client.get(reverse('perfil'))
        self.assertContains(perfil, 'Sí, tenemos talle L.')
        self.assertContains(perfil, 'Tenés 1 respuesta nueva')
        guardada.refresh_from_db()
        self.assertTrue(guardada.leida)

        perfil = self.client.get(reverse('perfil'))
        self.assertContains(perfil, 'Sí, tenemos talle L.')
        self.assertNotContains(perfil, 'Tenés 1 respuesta nueva')

    def test_responder_consulta_rechaza_mensaje_vacio(self):
        self.client.force_login(self.admin)
        self.client.post(
            reverse('administrador:consulta_responder', args=[self.consulta.pk]),
            {'mensaje': '   '},
        )

        self.assertFalse(RespuestaConsulta.objects.exists())
        self.assertEqual(len(mail.outbox), 0)

    def test_cliente_no_puede_responder_consultas(self):
        self.client.force_login(self.cliente_user)
        self.client.post(
            reverse('administrador:consulta_responder', args=[self.consulta.pk]),
            {'mensaje': 'Me respondo solo'},
        )

        self.assertFalse(RespuestaConsulta.objects.exists())

    def test_detalle_de_usuario_muestra_pedidos_mensajes_y_respuestas(self):
        RespuestaConsulta.objects.create(
            consulta=self.consulta,
            autor=self.admin,
            mensaje='Sí, tenemos talle L.',
        )
        ConsultaContacto.objects.create(
            nombre='Otra Persona',
            email='otra@example.com',
            mensaje='Mensaje de otra persona',
        )
        self.client.force_login(self.admin)

        respuesta = self.client.get(
            reverse('administrador:usuario_detalle', args=[self.cliente_user.pk])
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertContains(respuesta, self.pedido.codigo)
        self.assertContains(respuesta, 'Hola, ¿tienen talle L?')
        self.assertContains(respuesta, 'Sí, tenemos talle L.')
        self.assertNotContains(respuesta, 'Mensaje de otra persona')

    def test_detalle_de_usuario_no_permite_ver_cuentas_de_administrador(self):
        self.client.force_login(self.admin)

        respuesta = self.client.get(
            reverse('administrador:usuario_detalle', args=[self.admin.pk])
        )

        self.assertEqual(respuesta.status_code, 404)

    def test_el_menu_del_panel_no_tiene_pestana_de_respuestas(self):
        self.client.force_login(self.admin)

        respuesta = self.client.get(reverse('administrador:panel'))

        self.assertNotContains(respuesta, 'RESPUESTAS')

    def test_pie_de_la_consola_ya_no_tiene_contacto_ni_instagram(self):
        self.client.force_login(self.admin)

        respuesta = self.client.get(reverse('administrador:panel'))

        self.assertNotContains(respuesta, 'Instagram')
        self.assertNotContains(respuesta, '<span>Contacto</span>')