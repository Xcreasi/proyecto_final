from django.contrib import admin
from .models import (
    Usuario,
    Carrito,
    ItemCarrito, Pedido, DetallePedido, ConsultaContacto, RespuestaConsulta
)


class DetallePedidoInline(admin.TabularInline):
    model = DetallePedido
    extra = 0


class PedidoAdmin(admin.ModelAdmin):
    list_display = ('codigo', 'cliente_nombre', 'estado', 'total', 'fecha')
    inlines = [DetallePedidoInline]


# Registro de todos los modelos
admin.site.register(Usuario)
admin.site.register(Carrito)
admin.site.register(ItemCarrito)
admin.site.register(Pedido, PedidoAdmin)
admin.site.register(DetallePedido)
admin.site.register(ConsultaContacto)
admin.site.register(RespuestaConsulta)