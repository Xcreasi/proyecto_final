# Administrador/models.py
# Catálogo (categorías, productos, talles, banners) y pedidos no concretados.
# Este archivo NO importa nada de Cliente: Cliente usa estos modelos, y no al revés.

import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.utils import timezone

UMBRAL_POCO_STOCK = 5  # hasta esta cantidad total el producto figura como "Poco Stock"


# 0. BASE PARA CÓDIGOS LEGIBLES (PED-2026-0001, INT-2026-0003)
class CodigoAutomatico(models.Model):
    PREFIJO = ''
    codigo = models.CharField(max_length=30, unique=True, blank=True, editable=False)

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        if self.codigo:
            return super().save(*args, **kwargs)
        # Primero se guarda con un código temporal para obtener el id y luego se arma el definitivo.
        self.codigo = f"TMP-{uuid.uuid4().hex[:24]}"
        super().save(*args, **kwargs)
        self.codigo = f"{self.PREFIJO}-{self.fecha.year}-{self.pk:04d}"
        super().save(update_fields=['codigo'])


# 1. CATEGORÍAS
class Categoria(models.Model):
    nombre = models.CharField(max_length=60, unique=True)

    class Meta:
        verbose_name_plural = "Categorías"

    def __str__(self):
        return self.nombre


# 2. PRODUCTOS
class Producto(models.Model):
    sku = models.CharField(max_length=20, unique=True)
    nombre = models.CharField(max_length=100)
    categoria = models.ForeignKey(
        Categoria,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='productos'
    )
    precio = models.DecimalField(max_digits=12, decimal_places=2)
    descripcion = models.TextField(blank=True)
    imagen = models.ImageField(upload_to='productos/', null=True, blank=True)

    class Meta:
        ordering = ['-id']

    def stock_total(self):
        return sum(v.stock for v in self.variantes.all())

    def estado(self):
        total = self.stock_total()
        if total == 0:
            return 'Agotado'
        elif total <= UMBRAL_POCO_STOCK:
            return 'Poco Stock'
        return 'En Venta'

    def __str__(self):
        return f"{self.nombre} (${self.precio})"


# 3. VARIACIÓN POR TALLE Y COLOR (cada talle con su propio stock)
class VarianteProducto(models.Model):
    producto = models.ForeignKey(Producto, on_delete=models.CASCADE, related_name='variantes')
    talle = models.CharField(max_length=10)
    color = models.CharField(max_length=30, blank=True, default='Único')
    stock = models.PositiveIntegerField(default=0)

    class Meta:
        unique_together = ('producto', 'talle', 'color')

    def __str__(self):
        return f"{self.producto.nombre} - Talle: {self.talle} / Color: {self.color} (Stock: {self.stock})"


# 4. BANNERS Y PROMOCIONES
class Banner(models.Model):
    nombre = models.CharField(max_length=60)
    descripcion = models.CharField(max_length=160, blank=True)
    # 0 = sin descuento
    descuento = models.PositiveIntegerField(
        default=0,
        validators=[MinValueValidator(0), MaxValueValidator(100)],
    )
    productos = models.ManyToManyField(Producto, related_name='banners', blank=True)
    activo = models.BooleanField(default=True)

    def __str__(self):
        return self.nombre


# 5. PEDIDOS NO CONCRETADOS (pestaña "No Concretados" de Pedidos)
class PedidoNoConcretado(CodigoAutomatico):
    PREFIJO = 'INT'  # códigos tipo INT-2026-0012

    class Tipo(models.TextChoices):
        RECHAZADO = 'rechazado', 'Pago Rechazado'
        ABANDONADO = 'abandonado', 'Carrito Abandonado'
        CANCELADO = 'cancelado', 'Cancelado por Usuario'

    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='intentos_no_concretados',
    )
    cliente_nombre = models.CharField(max_length=80)
    cliente_email = models.EmailField(blank=True)
    tipo = models.CharField(max_length=20, choices=Tipo.choices)
    # Rechazado: "Fondos insuficientes (Error 204)". Cancelado: motivo informado por el cliente.
    motivo = models.CharField(max_length=200, blank=True)
    # Abandonado: dónde dejó la compra ("Cálculo de envío a domicilio").
    punto_salida = models.CharField(max_length=120, blank=True)
    # Rechazado: "Mastercard Débito". Nunca se guarda el número de tarjeta.
    medio_cobro = models.CharField(max_length=60, blank=True)
    # Valor en riesgo (rechazado), potencial (abandonado) o total intentado (cancelado).
    valor = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    fecha = models.DateTimeField(default=timezone.now)

    class Meta:
        ordering = ['-fecha']
        verbose_name = 'Pedido no concretado'
        verbose_name_plural = 'Pedidos no concretados'

    def calcular_valor(self):
        """Recalcula el valor a partir de los artículos y lo guarda."""
        self.valor = sum(item.subtotal() for item in self.items.all())
        self.save(update_fields=['valor'])

    def __str__(self):
        return f"{self.codigo} - {self.cliente_nombre} ({self.get_tipo_display()})"


class ItemNoConcretado(models.Model):
    """Artículos intentados (rechazado) o dejados en la bolsa (abandonado)."""
    incidente = models.ForeignKey(PedidoNoConcretado, on_delete=models.CASCADE, related_name='items')
    variante = models.ForeignKey(
        VarianteProducto,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='+',
    )
    nombre_producto = models.CharField(max_length=100)
    talle = models.CharField(max_length=10, blank=True)
    color = models.CharField(max_length=30, blank=True)
    cantidad = models.PositiveIntegerField(default=1)
    precio_unitario = models.DecimalField(max_digits=12, decimal_places=2)

    def subtotal(self):
        return self.precio_unitario * self.cantidad

    def __str__(self):
        return f"{self.cantidad}x {self.nombre_producto} - {self.incidente.codigo}"


# 6. RECUPERACIÓN: recordatorio o cupón enviado por el admin sobre un pedido no concretado
class RecuperacionPedido(models.Model):
    class Modo(models.TextChoices):
        RECORDATORIO = 'recordatorio', 'Recordatorio'
        DESCUENTO = 'descuento', 'Descuento'

    class Alcance(models.TextChoices):
        TODO = 'all', 'Todo el pedido'
        PERSONALIZADO = 'custom', 'Productos o categorías'

    DESCUENTO_POR_DEFECTO = 10

    incidente = models.ForeignKey(PedidoNoConcretado, on_delete=models.CASCADE, related_name='recuperaciones')
    modo = models.CharField(max_length=20, choices=Modo.choices)
    mensaje = models.CharField(max_length=300, blank=True)
    porcentaje = models.PositiveSmallIntegerField(
        null=True,
        blank=True,
        validators=[MinValueValidator(1), MaxValueValidator(100)],
    )
    alcance = models.CharField(max_length=10, choices=Alcance.choices, default=Alcance.TODO)
    # Solo se usa con alcance "custom". Marcar una categoría en la pantalla = incluir todos sus productos.
    productos = models.ManyToManyField(Producto, related_name='recuperaciones', blank=True)
    fecha_envio = models.DateTimeField(auto_now_add=True)
    enviado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='recuperaciones_enviadas',
    )

    class Meta:
        ordering = ['-fecha_envio']
        verbose_name = 'Recuperación de pedido'
        verbose_name_plural = 'Recuperaciones de pedidos'

    @staticmethod
    def mensaje_por_defecto(nombre):
        return (
            f"Hola {nombre}, vimos que dejaste tu compra sin terminar. Tus prendas siguen esperándote: "
            "¿querés completar tu pedido? Si necesitás ayuda con talles o tenés alguna duda, "
            "escribinos y te asesoramos."
        )

    def clean(self):
        errores = {}
        if self.modo == self.Modo.RECORDATORIO and not self.mensaje.strip():
            errores['mensaje'] = 'Escribí un mensaje para enviar el recordatorio.'
        if self.modo == self.Modo.DESCUENTO and self.porcentaje is None:
            errores['porcentaje'] = 'El descuento debe ser un entero entre 1 y 100.'
        if errores:
            raise ValidationError(errores)
        # Nota: que "custom" tenga al menos un producto se valida en el form/vista,
        # porque un ManyToMany no se puede comprobar antes de guardar.

    def __str__(self):
        detalle = f"-{self.porcentaje}%" if self.modo == self.Modo.DESCUENTO else "recordatorio"
        return f"{detalle} a {self.incidente.cliente_nombre} ({self.incidente.codigo})"