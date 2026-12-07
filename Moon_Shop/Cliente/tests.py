import json
import os
import sys
from datetime import timedelta
from decimal import Decimal
from io import StringIO
from unittest.mock import patch

from django.apps import apps as django_apps
from django.contrib.auth import get_user_model
from django.core import mail
from django.core.management import call_command
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from Administrador.models import Categoria, Producto, VarianteProducto
from Cliente.forms import (
    ConsultaContactoForm,
    PedidoCheckoutForm,
    RegistroClienteForm,
)
from Cliente.models import ConsultaContacto, ItemCarrito, Pedido, Usuario


class FormulariosClienteTests(TestCase):
    def test_registro_rechaza_contrasenas_distintas(self):
        form = RegistroClienteForm(
            data={
                'username': 'cliente-prueba',
                'email': 'cliente@example.com',
                'password': 'clave-segura',
                'password2': 'clave-diferente',
            }
        )

        self.assertFalse(form.is_valid())
        self.assertIn('password2', form.errors)

    def test_checkout_rechaza_direccion_vacia(self):
        form = PedidoCheckoutForm(
            data={
                'cliente_nombre': 'Cliente',
                'cliente_email': 'cliente@example.com',
                'direccion_envio': ' ',
                'metodo_pago': 'Mercado Pago',
                'tarjeta_ultimos4': '',
            }
        )

        self.assertFalse(form.is_valid())
        self.assertIn('direccion_envio', form.errors)

    def test_contacto_rechaza_mensaje_vacio(self):
        form = ConsultaContactoForm(
            data={
                'nombre': 'Cliente',
                'email': 'cliente@example.com',
                'mensaje': ' ',
            }
        )

        self.assertFalse(form.is_valid())
        self.assertIn('mensaje', form.errors)

    @override_settings(
        EMAIL_BACKEND='django.core.mail.backends.locmem.EmailBackend',
        EMAIL_CONSULTAS='admin@example.com',
    )
    def test_contacto_guarda_consulta_y_envia_correo(self):
        respuesta = self.client.post(
            reverse('cliente_contacto'),
            data={
                'nombre': 'Cliente Prueba',
                'email': 'cliente@example.com',
                'mensaje': 'Consulta de integración',
            },
        )

        self.assertEqual(respuesta.status_code, 200)
        self.assertTrue(respuesta.json()['ok'])
        consulta = ConsultaContacto.objects.get()
        self.assertEqual(consulta.nombre, 'Cliente Prueba')
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['admin@example.com'])


class PaginasClienteTests(TestCase):
    def test_perfil_sin_sesion_redirige_al_inicio(self):
        respuesta = self.client.get(reverse('perfil'))

        self.assertRedirects(respuesta, reverse('index'))

    def test_paginas_usan_la_plantilla_base_del_cliente(self):
        paginas = (
            ('index', 'Cliente/index.html'),
            ('tienda', 'Cliente/tienda.html'),
            ('sobre_nosotros', 'Cliente/sobre_nosotros.html'),
            ('terminos_condiciones', 'Administrador/includes/modals/terminos_condiciones.html'),
            ('politica_privacidad', 'Administrador/includes/modals/politica_privacidad.html'),
        )

        for nombre_url, plantilla in paginas:
            with self.subTest(pagina=nombre_url):
                respuesta = self.client.get(reverse(nombre_url))

                self.assertEqual(respuesta.status_code, 200)
                self.assertTemplateUsed(respuesta, plantilla)

    def test_pie_de_cliente_enlaza_las_paginas_legales(self):
        respuesta = self.client.get(reverse('index'))

        self.assertContains(
            respuesta,
            f'href="{reverse("politica_privacidad")}"',
        )
        self.assertContains(
            respuesta,
            f'href="{reverse("terminos_condiciones")}"',
        )

    def test_index_incluye_carrito_y_modales_de_autenticacion_separados(self):
        respuesta = self.client.get(reverse('index'))

        self.assertEqual(respuesta.status_code, 200)
        self.assertTemplateUsed(respuesta, 'Cliente/includes/modals/carrito_cliente.html')
        self.assertTemplateUsed(respuesta, 'Cliente/includes/modals/iniciar_sesion_cliente.html')
        self.assertTemplateUsed(respuesta, 'Cliente/includes/modals/registrar_cliente.html')
        self.assertContains(respuesta, 'id="moon-global-cart"')
        self.assertContains(respuesta, 'id="moon-login-form"')
        self.assertContains(respuesta, 'id="moon-register-form"')

    def test_tienda_vacia_no_muestra_mensaje_de_filtros_sin_resultados(self):
        respuesta = self.client.get(reverse('tienda'))

        self.assertContains(respuesta, 'Todavía no hay productos en la tienda.')
        self.assertNotContains(
            respuesta,
            'No encontramos productos con esa búsqueda o esos filtros.',
        )


class PaginasLegalesSegunCuentaTests(TestCase):
    def setUp(self):
        user_model = get_user_model()
        self.admin = user_model.objects.create_user(
            username='legal-admin',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.cliente_user = user_model.objects.create_user(
            username='legal-cliente',
            password='Cliente-Password-482!',
        )

    def test_administrador_ve_las_paginas_legales_dentro_de_la_consola(self):
        self.client.force_login(self.admin)

        for nombre_url in ('terminos_condiciones', 'politica_privacidad'):
            with self.subTest(pagina=nombre_url):
                respuesta = self.client.get(reverse(nombre_url))

                self.assertEqual(respuesta.status_code, 200)
                self.assertTemplateUsed(respuesta, 'Administrador/panel.html')
                self.assertTemplateNotUsed(respuesta, 'Cliente/index.html')
                self.assertContains(respuesta, 'Volver al panel')
                self.assertContains(respuesta, reverse('administrador:usuarios'))

    def test_cliente_y_visitante_ven_las_paginas_legales_en_la_tienda(self):
        for nombre_url in ('terminos_condiciones', 'politica_privacidad'):
            for usuario in (None, self.cliente_user):
                with self.subTest(pagina=nombre_url, usuario=usuario):
                    if usuario:
                        self.client.force_login(usuario)
                    else:
                        self.client.logout()

                    respuesta = self.client.get(reverse(nombre_url))

                    self.assertEqual(respuesta.status_code, 200)
                    self.assertTemplateUsed(respuesta, 'Cliente/index.html')
                    self.assertTemplateNotUsed(respuesta, 'Administrador/panel.html')
                    self.assertNotContains(respuesta, 'Volver al panel')

    def test_administrador_sigue_con_su_sesion_despues_de_ver_las_paginas_legales(self):
        self.client.force_login(self.admin)

        self.client.get(reverse('terminos_condiciones'))
        self.client.get(reverse('politica_privacidad'))
        respuesta = self.client.get(reverse('administrador:panel'))

        self.assertEqual(respuesta.status_code, 200)


class ProgramadorEliminacionTests(TestCase):
    def test_programador_se_inicia_en_el_proceso_del_servidor_y_no_en_tests(self):
        app_config = django_apps.get_app_config('Cliente')

        with patch('Cliente.scheduler.start_account_deletion_scheduler') as start_scheduler:
            with patch.object(sys, 'argv', ['manage.py', 'runserver']):
                with patch.dict(os.environ, {'RUN_MAIN': 'true'}):
                    app_config.ready()
            start_scheduler.assert_called_once_with()

            start_scheduler.reset_mock()
            with patch.object(sys, 'argv', ['manage.py', 'test']):
                app_config.ready()
            start_scheduler.assert_not_called()


class CuentasYCatalogoClienteTests(TestCase):
    def test_cliente_puede_programar_y_cancelar_eliminacion_desde_perfil(self):
        user = get_user_model().objects.create_user(
            username='cliente-baja',
            email='baja@example.com',
            password='Safe-Password-482!',
        )
        self.client.force_login(user)

        antes = timezone.now()
        programada = self.client.post(
            reverse('cliente_eliminar_cuenta'),
            data=json.dumps({}),
            content_type='application/json',
        )
        despues = timezone.now()

        self.assertEqual(programada.status_code, 200)
        user.perfil.refresh_from_db()
        self.assertGreaterEqual(user.perfil.fecha_eliminacion, antes + timedelta(days=7))
        self.assertLessEqual(user.perfil.fecha_eliminacion, despues + timedelta(days=7))

        perfil = self.client.get(reverse('perfil'))
        self.assertEqual(perfil.status_code, 200)
        self.assertContains(perfil, 'class="perfil-cuenta-btn moon-perfil-cancel-delete"')
        self.assertEqual(perfil.content.decode().count('data-perfil-panel='), 2)
        self.assertEqual(perfil.content.decode().count('id="perfil-panel-datos"'), 1)
        self.assertEqual(perfil.content.decode().count('id="perfil-panel-pedidos"'), 1)
        self.assertTemplateUsed(
            perfil,
            'Cliente/includes/perfil/confirmar_cancelar_pedido_cliente.html',
        )

        cancelada = self.client.post(
            reverse('cliente_cancelar_eliminacion'),
            data=json.dumps({}),
            content_type='application/json',
        )

        self.assertEqual(cancelada.status_code, 200)
        user.perfil.refresh_from_db()
        self.assertIsNone(user.perfil.fecha_eliminacion)

        perfil = self.client.get(reverse('perfil'))
        self.assertContains(perfil, 'class="perfil-cuenta-btn perfil-cuenta-btn-danger moon-perfil-delete"')

    def test_eliminacion_vencida_borra_cuenta_y_conserva_pedidos(self):
        user = get_user_model().objects.create_user(
            username='cliente-vencido',
            email='vencido@example.com',
            password='Safe-Password-482!',
        )
        pedido = Pedido.objects.create(
            usuario=user,
            cliente_nombre=user.username,
            cliente_email=user.email,
            direccion_envio='Dirección de prueba',
        )
        user.perfil.fecha_eliminacion = timezone.now() - timedelta(seconds=1)
        user.perfil.save(update_fields=['fecha_eliminacion'])

        salida = StringIO()
        call_command('procesar_eliminaciones_cuenta', stdout=salida)

        self.assertFalse(get_user_model().objects.filter(pk=user.pk).exists())
        pedido.refresh_from_db()
        self.assertIsNone(pedido.usuario_id)
        self.assertTrue(Pedido.objects.filter(pk=pedido.pk).exists())
        self.assertIn('Se eliminaron 1 cuentas vencidas.', salida.getvalue())

        admin = get_user_model().objects.create_user(
            username='admin-pedidos-retencion',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.client.force_login(admin)
        pedidos_admin = self.client.get(reverse('administrador:pedidos'))
        self.assertContains(pedidos_admin, pedido.codigo)
        self.assertContains(pedidos_admin, pedido.cliente_nombre)

    def test_cuenta_en_eliminacion_no_puede_agregar_al_carrito_ni_realizar_pedidos(self):
        user = get_user_model().objects.create_user(
            username='cliente-bloqueado',
            email='bloqueado@example.com',
            password='Safe-Password-482!',
        )
        user.perfil.fecha_eliminacion = timezone.now() + timedelta(days=3)
        user.perfil.save(update_fields=['fecha_eliminacion'])
        self.client.force_login(user)

        carrito = self.client.post(
            reverse('cliente_carrito'),
            data=json.dumps({'action': 'add', 'variant_id': 1}),
            content_type='application/json',
        )
        pedido = self.client.post(
            reverse('cliente_pedido'),
            data=json.dumps({
                'telefono': '1123456789',
                'ciudad': 'Buenos Aires',
                'distrito': 'Centro',
                'direccion': 'Calle 123',
                'metodo_pago': 'mercadopago',
            }),
            content_type='application/json',
        )

        self.assertEqual(carrito.status_code, 403)
        self.assertEqual(pedido.status_code, 403)
        self.assertEqual(Pedido.objects.count(), 0)
    def test_cliente_no_puede_cancelar_eliminacion_vencida(self):
        user = get_user_model().objects.create_user(
            username='cliente-baja-vencida',
            email='baja-vencida@example.com',
            password='Safe-Password-482!',
        )
        user.perfil.fecha_eliminacion = timezone.now() - timedelta(seconds=1)
        user.perfil.save(update_fields=['fecha_eliminacion'])
        self.client.force_login(user)

        response = self.client.post(
            reverse('cliente_cancelar_eliminacion'),
            data=json.dumps({}),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 400)
        user.perfil.refresh_from_db()
        self.assertIsNotNone(user.perfil.fecha_eliminacion)

    def test_administrador_no_puede_programar_ni_cancelar_eliminacion_de_cuenta(self):
        admin = get_user_model().objects.create_user(
            username='admin-baja',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.client.force_login(admin)

        for nombre_url in ('cliente_eliminar_cuenta', 'cliente_cancelar_eliminacion'):
            with self.subTest(url=nombre_url):
                response = self.client.post(
                    reverse(nombre_url),
                    data=json.dumps({}),
                    content_type='application/json',
                )
                self.assertEqual(response.status_code, 401)

    def test_registro_crea_cuenta_perfil_y_carrito_y_aparece_en_admin(self):
        response = self.client.post(
            reverse('cliente_registro'),
            data=json.dumps({
                'username': 'cliente-nuevo',
                'email': 'cliente@example.com',
                'password': 'Safe-Password-482!',
                'password2': 'Safe-Password-482!',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 201)
        user = get_user_model().objects.get(username='cliente-nuevo')
        self.assertTrue(user.check_password('Safe-Password-482!'))
        self.assertTrue(Usuario.objects.filter(usuario=user).exists())
        self.assertTrue(hasattr(user, 'carrito'))
        admin = get_user_model().objects.create_user(
            username='admin-test',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.client.force_login(admin)
        self.assertContains(
            self.client.get(reverse('administrador:usuarios')),
            'cliente@example.com',
        )

    def test_registro_rechaza_nombre_o_correo_duplicado(self):
        get_user_model().objects.create_user(
            username='cliente-existente',
            email='existente@example.com',
            password='Safe-Password-482!',
        )

        response = self.client.post(
            reverse('cliente_registro'),
            data=json.dumps({
                'username': 'CLIENTE-EXISTENTE',
                'email': 'otra@example.com',
                'password': 'Safe-Password-482!',
                'password2': 'Safe-Password-482!',
            }),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 400)
        self.assertIn('Ya existe una cuenta', response.json()['error'])

    def test_inicio_y_cierre_de_sesion_usan_sesion_django(self):
        user = get_user_model().objects.create_user(
            username='cliente-login',
            email='login@example.com',
            password='Safe-Password-482!',
        )
        login = self.client.post(
            reverse('cliente_login'),
            data=json.dumps({
                'username': user.username,
                'email': user.email,
                'password': 'Safe-Password-482!',
            }),
            content_type='application/json',
        )

        self.assertEqual(login.status_code, 200)
        self.assertTrue(self.client.get(reverse('index')).context['user'].is_authenticated)
        logout = self.client.post(
            reverse('cliente_logout'),
            data=json.dumps({}),
            content_type='application/json',
        )
        self.assertEqual(logout.status_code, 200)
        self.assertFalse(self.client.get(reverse('index')).context['user'].is_authenticated)

    def test_catalogo_muestra_productos_y_categorias_de_la_base(self):
        category = Categoria.objects.create(nombre='Tops de temporada')
        product = Producto.objects.create(
            sku='9001',
            nombre='Remera real',
            categoria=category,
            precio='12500.00',
        )
        VarianteProducto.objects.create(
            producto=product,
            talle='M',
            color='Negro',
            stock=3,
        )

        response = self.client.get(reverse('tienda'))

        self.assertEqual(response.status_code, 200)
        self.assertContains(response, 'Remera real')
        self.assertContains(response, 'Tops de temporada')
        self.assertContains(response, 'data-variant-id=')
        self.assertNotContains(response, 'Buzo Oversize Beige')

    def test_carrito_de_usuario_se_guarda_en_base_y_es_visible_en_admin(self):
        user = get_user_model().objects.create_user(
            username='cliente-carrito',
            email='carrito@example.com',
            password='Safe-Password-482!',
        )
        product = Producto.objects.create(
            sku='9002',
            nombre='Camisa vinculada',
            precio='10000.00',
        )
        variant = VarianteProducto.objects.create(
            producto=product,
            talle='S',
            stock=2,
        )
        self.client.force_login(user)

        response = self.client.post(
            reverse('cliente_carrito'),
            data=json.dumps({'action': 'add', 'variant_id': variant.pk}),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200)
        self.assertEqual(ItemCarrito.objects.get(carrito=user.carrito).cantidad, 1)
        self.client.logout()
        admin = get_user_model().objects.create_user(
            username='admin-carrito',
            password='Admin-Password-482!',
            is_staff=True,
        )
        self.client.force_login(admin)
        self.assertContains(
            self.client.get(reverse('administrador:usuarios')),
            'Camisa vinculada',
        )

    def test_actualizar_perfil_parcial_conserva_campos_omitidos(self):
        user = get_user_model().objects.create_user(
            username='cliente-perfil-parcial',
            email='perfil@example.com',
            password='Safe-Password-482!',
        )
        user.perfil.telefono = '1122334455'
        user.perfil.ciudad = 'Ciudad anterior'
        user.perfil.direccion = 'Calle anterior 123'
        user.perfil.save()
        self.client.force_login(user)

        response = self.client.post(
            reverse('cliente_actualizar_perfil'),
            data=json.dumps({'ciudad': 'Ciudad nueva'}),
            content_type='application/json',
        )

        self.assertEqual(response.status_code, 200)
        user.perfil.refresh_from_db()
        self.assertEqual(user.perfil.telefono, '1122334455')
        self.assertEqual(user.perfil.ciudad, 'Ciudad nueva')
        self.assertEqual(user.perfil.direccion, 'Calle anterior 123')

    def test_compra_y_cancelacion_de_pedido_restauran_stock(self):
        user = get_user_model().objects.create_user(
            username='cliente-pedido-cancelar',
            email='pedido@example.com',
            password='Safe-Password-482!',
        )
        product = Producto.objects.create(
            sku='9010',
            nombre='Producto cancelable',
            precio='1500.00',
        )
        variant = VarianteProducto.objects.create(
            producto=product,
            talle='M',
            color='Negro',
            stock=3,
        )
        ItemCarrito.objects.create(
            carrito=user.carrito,
            variante=variant,
            cantidad=2,
        )
        self.client.force_login(user)

        checkout = self.client.post(
            reverse('cliente_pedido'),
            data=json.dumps({
                'telefono': '1123456789',
                'ciudad': 'Buenos Aires',
                'distrito': 'Centro',
                'direccion': 'Calle 123',
                'metodo_pago': 'mercadopago',
            }),
            content_type='application/json',
        )

        self.assertEqual(checkout.status_code, 201)
        self.assertEqual(checkout.json()['estado_pago'], 'pendiente')
        pedido = Pedido.objects.get(codigo=checkout.json()['codigo'])
        detalle = pedido.detalles.get()
        self.assertEqual(pedido.estado, Pedido.Estado.PENDIENTE)
        self.assertEqual(detalle.precio_unitario, Decimal('1500.00'))
        variant.refresh_from_db()
        self.assertEqual(variant.stock, 1)
        self.assertFalse(user.carrito.items.exists())

        cancellation = self.client.post(
            reverse('cliente_cancelar_pedido'),
            data=json.dumps({'pedido': pedido.pk}),
            content_type='application/json',
        )

        self.assertEqual(cancellation.status_code, 200)
        pedido.refresh_from_db()
        variant.refresh_from_db()
        self.assertEqual(pedido.estado, Pedido.Estado.CANCELADO)
        self.assertEqual(variant.stock, 3)