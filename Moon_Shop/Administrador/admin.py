from django.contrib import admin
from .models import (
    Categoria, Producto, VarianteProducto, Banner,
    PedidoNoConcretado, ItemNoConcretado, RecuperacionPedido
)


class VarianteInline(admin.TabularInline):
    model = VarianteProducto
    extra = 1


class ItemNoConcretadoInline(admin.TabularInline):
    model = ItemNoConcretado
    extra = 0


class ProductoAdmin(admin.ModelAdmin):
    list_display = ('sku', 'nombre', 'categoria', 'precio')
    inlines = [VarianteInline]


class PedidoNoConcretadoAdmin(admin.ModelAdmin):
    list_display = ('codigo', 'cliente_nombre', 'tipo', 'valor', 'fecha')
    inlines = [ItemNoConcretadoInline]


# Registro de todos los modelos
admin.site.register(Categoria)
admin.site.register(Producto, ProductoAdmin)
admin.site.register(VarianteProducto)
admin.site.register(Banner)
admin.site.register(PedidoNoConcretado, PedidoNoConcretadoAdmin)
admin.site.register(ItemNoConcretado)
admin.site.register(RecuperacionPedido)