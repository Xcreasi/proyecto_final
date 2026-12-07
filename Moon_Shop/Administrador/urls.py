from django.urls import path
from Administrador import views

app_name = 'administrador'

urlpatterns = [
    path('administrador/login/', views.iniciar_sesion_administrador, name='login'),
    path('administrador/logout/', views.cerrar_sesion_administrador, name='logout'),
    path('administrador/', views.mostrar_panel, name='panel'),
    path('productos/', views.mostrar_productos, name='productos'),
    path('productos/nuevo/', views.crear_producto, name='producto_crear'),
    path('productos/<int:producto_id>/editar/', views.editar_producto, name='producto_editar'),
    path('productos/<int:producto_id>/eliminar/', views.eliminar_producto, name='producto_eliminar'),
    path('productos/<int:producto_id>/stock/', views.actualizar_stock_producto, name='producto_stock'),
    path('categorias/nueva/', views.crear_categoria, name='categoria_crear'),
    path('categorias/<int:categoria_id>/editar/', views.editar_categoria, name='categoria_editar'),
    path('categorias/<int:categoria_id>/eliminar/', views.eliminar_categoria, name='categoria_eliminar'),
    path('usuarios/', views.mostrar_usuarios, name='usuarios'),
    path('usuarios/nuevo/', views.crear_usuario, name='usuario_crear'),
    path('usuarios/<int:usuario_id>/', views.mostrar_detalle_usuario, name='usuario_detalle'),
    path('usuarios/<int:usuario_id>/eliminar/', views.eliminar_usuario, name='usuario_eliminar'),
    path('banners/nuevo/', views.crear_banner, name='banner_crear'),
    path('banners/<int:banner_id>/editar/', views.editar_banner, name='banner_editar'),
    path('banners/<int:banner_id>/eliminar/', views.eliminar_banner, name='banner_eliminar'),
    path('pedidos/', views.mostrar_pedidos, name='pedidos'),
    path('pedidos/<int:pedido_id>/estado/', views.actualizar_estado_pedido, name='pedido_estado'),
    path('consultas/', views.mostrar_consultas, name='consultas'),
    path('consultas/<int:consulta_id>/leida/', views.marcar_consulta_leida, name='consulta_leida'),
    path('consultas/<int:consulta_id>/responder/', views.responder_consulta, name='consulta_responder'),
]