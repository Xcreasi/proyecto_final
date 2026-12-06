from django.urls import path
from Cliente import views

urlpatterns = [
    path('cliente/', views.mostrar_index, name='index'),
    path('cliente/registro/', views.registrar_cliente, name='cliente_registro'),
    path('cliente/login/', views.iniciar_sesion_cliente, name='cliente_login'),
    path('cliente/logout/', views.cerrar_sesion_cliente, name='cliente_logout'),
    path('cliente/eliminar-cuenta/', views.programar_eliminacion_cuenta, name='cliente_eliminar_cuenta'),
    path('cliente/cancelar-eliminacion/', views.cancelar_eliminacion_cuenta, name='cliente_cancelar_eliminacion'),
    path('cliente/perfil/actualizar/', views.actualizar_datos_perfil, name='cliente_actualizar_perfil'),
    path('cliente/cuenta/eliminacion/', views.gestionar_eliminacion_cuenta, name='cliente_gestionar_eliminacion'),
    path('cliente/carrito/', views.gestionar_carrito, name='cliente_carrito'),
    path('tienda/', views.mostrar_tienda, name='tienda'),
    path('cliente/pedido/', views.crear_pedido, name='cliente_pedido'),
    path('cliente/pedido/cancelar/', views.cancelar_pedido, name='cliente_cancelar_pedido'),
    path('sobre_nosotros/', views.mostrar_sobre_nosotros, name='sobre_nosotros'),
    path('terminos-y-condiciones/', views.mostrar_terminos_condiciones, name='terminos_condiciones'),
    path('politica-de-privacidad/', views.mostrar_politica_privacidad, name='politica_privacidad'),
    path('cliente/contacto/', views.enviar_consulta_contacto, name='cliente_contacto'),
    path('perfil/', views.mostrar_perfil, name='perfil'),
]