# Cliente/models.py
# Usuarios, carritos, pedidos y contacto.
# El catálogo (categorías, productos, talles, banners) vive en Administrador.models.

import math
from datetime import timedelta

from django.contrib.auth.models import User
from django.contrib.auth.signals import user_logged_in, user_logged_out
from django.core.exceptions import ValidationError
from django.db import models, transaction
from django.db.models import F
from django.db.models.signals import post_save
from django.dispatch import receiver
from django.utils import timezone

from Administrador.models import CodigoAutomatico, VarianteProducto

MINUTOS_ACTIVO = 5  # si el usuario no hizo nada en la página en estos minutos, figura como inactivo


# 1. PERFIL DE USUARIO (cliente)
class Usuario(models.Model):
    usuario = models.OneToOneField(User, on_delete=models.CASCADE, related_name='perfil')
    telefono = models.CharField(max_length=20, blank=True)
    direccion = models.CharField(max_length=200, blank=True)
    ciudad = models.CharField(max_length=100, blank=True)
    codigo_postal = models.CharField(max_length=10, blank=True)
    fecha_eliminacion = models.DateTimeField(null=True, blank=True, db_index=True)
    # Última vez que la persona hizo algo dentro de la página. Vacío = no está conectada.
    ultima_actividad = models.DateTimeField(null=True, blank=True)

    @property
    def nombre_usuario(self):
        return self.usuario.username

    @property
    def nombre_completo(self):
        return self.usuario.get_full_name() or self.usuario.username

    @property
    def correo(self):
        return self.usuario.email

    @property
    def fecha_registro(self):
        return self.usuario.date_joined

    def gasto_total(self):
        """Dinero gastado en la tienda (suma de sus pedidos concretados)."""
        return self.usuario.mis_pedidos.aggregate(total=models.Sum('total'))['total'] or 0

    def pedidos_anteriores(self):
        """Pedidos con su detalle (productos comprados, monto y fecha)."""
        return self.usuario.mis_pedidos.prefetch_related('detalles')

    def carrito_actual(self):
        return getattr(self.usuario, 'carrito', None)

    def tiene_carrito_activo(self):
        carrito = self.carrito_actual()
        return bool(carrito and carrito.items.exists())

    def esta_activo(self):
        """Activo = está dentro de la página ahora mismo (movió algo hace pocos minutos)."""
        if not self.ultima_actividad:
            return False
        return self.ultima_actividad >= timezone.now() - timedelta(minutes=MINUTOS_ACTIVO)

    @property
    def eliminacion_pendiente(self):
        return self.fecha_eliminacion is not None

    @property
    def eliminacion_programada(self):
        return self.fecha_eliminacion

    @property
    def dias_restantes(self):
        if self.fecha_eliminacion is None:
            return 0
        segundos = (self.fecha_eliminacion - timezone.now()).total_seconds()
        return max(0, math.ceil(segundos / timedelta(days=1).total_seconds()))

    def programar_eliminacion(self):
        if self.fecha_eliminacion is None:
            self.fecha_eliminacion = timezone.now() + timedelta(days=7)
            self.save(update_fields=["fecha_eliminacion"])

    def cancelar_eliminacion(self):
        if self.fecha_eliminacion is None:
            raise ValidationError("Tu cuenta no tiene una eliminación pendiente.")
        if self.fecha_eliminacion <= timezone.now():
            raise ValidationError("Ya venció el plazo para cancelar la eliminación.")
        self.fecha_eliminacion = None
        self.save(update_fields=["fecha_eliminacion"])

    @classmethod
    def eliminar_cuentas_vencidas(cls):
        perfil_ids = list(
            cls.objects.filter(
                fecha_eliminacion__lte=timezone.now(),
                usuario__is_staff=False,
                usuario__is_superuser=False,
            ).values_list("pk", flat=True)
        )
        eliminados = 0
        for perfil_id in perfil_ids:
            with transaction.atomic():
                perfil = (
                    cls.objects.select_for_update()
                    .select_related("usuario")
                    .filter(
                        pk=perfil_id,
                        fecha_eliminacion__lte=timezone.now(),
                        usuario__is_staff=False,
                        usuario__is_superuser=False,
                    )
                    .first()
                )
                if perfil is None:
                    continue
                perfil.usuario.delete()
                eliminados += 1
        return eliminados

    def __str__(self):
        return f"Perfil de {self.usuario.username}"


# 2. CARRITO
class Carrito(models.Model):
    usuario = models.OneToOneField(User, on_delete=models.CASCADE, related_name='carrito')
    fecha_actualizacion = models.DateTimeField(auto_now=True)

    def total(self):
        return sum(item.subtotal() for item in self.items.all())

    def total_articulos(self):
        return sum(item.cantidad for item in self.items.all())

    def __str__(self):
        return f"Carrito de {self.usuario.username}"


class ItemCarrito(models.Model):
    carrito = models.ForeignKey(Carrito, on_delete=models.CASCADE, related_name='items')
    variante = models.ForeignKey(VarianteProducto, on_delete=models.CASCADE)
    cantidad = models.PositiveIntegerField(default=1)

    class Meta:
        unique_together = ('carrito', 'variante')

    def subtotal(self):
        return self.variante.producto.precio * self.cantidad

    def __str__(self):
        return f"{self.cantidad}x {self.variante.producto.nombre} ({self.variante.talle})"


# 3. PEDIDOS Y HISTORIAL
class Pedido(CodigoAutomatico):
    PREFIJO = 'PED'

    class Estado(models.TextChoices):
        PENDIENTE = 'pendiente', 'Pendiente'
        ENVIADO = 'enviado', 'Enviado'
        ENTREGADO = 'entregado', 'Entregado'
        CANCELADO = 'cancelado', 'Cancelado'

    # Métodos de pago que puede elegir el cliente: clave que llega del formulario -> texto que se guarda
    METODOS_PAGO = {
        'debito': 'Tarjeta de débito',
        'credito': 'Tarjeta de crédito',
        'mercadopago': 'Mercado Pago',
    }

    usuario = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='mis_pedidos'
    )
    cliente_nombre = models.CharField(max_length=80)
    cliente_email = models.EmailField()
    direccion_envio = models.CharField(max_length=200)
    estado = models.CharField(max_length=30, choices=Estado.choices, default=Estado.PENDIENTE)
    metodo_pago = models.CharField(max_length=50, default='Mercado Pago')
    # Solo los últimos 4 dígitos para mostrar "Visa Débito (•••• 9021)". Nunca el número completo.
    tarjeta_ultimos4 = models.CharField(max_length=4, blank=True)
    total = models.DecimalField(max_digits=12, decimal_places=2, default=0)
    fecha = models.DateTimeField(auto_now_add=True)
    fecha_envio = models.DateTimeField(null=True, blank=True)
    fecha_entrega = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-fecha']

    @property
    def codigo_factura(self):
        return self.codigo.replace('PED', 'FAC', 1)

    def actualizar_total(self):
        self.total = sum(detalle.subtotal() for detalle in self.detalles.all())
        self.save(update_fields=['total'])

    def despachar(self):
        """Botón "Despachar": pendiente -> enviado."""
        self.estado = self.Estado.ENVIADO
        self.fecha_envio = timezone.now()
        self.save(update_fields=['estado', 'fecha_envio'])

    def puede_cancelarse(self):
        """El cliente solo puede cancelar mientras el pedido sigue pendiente (no se envió)."""
        return self.estado == self.Estado.PENDIENTE and not self.fecha_envio

    def cancelar(self):
        """Cancela el pedido y devuelve el stock de cada producto.

        Todo ocurre junto. Si el pedido ya se envió (o ya estaba cancelado)
        lanza ValidationError y no se toca nada.
        """
        with transaction.atomic():
            # Se vuelve a leer con bloqueo por si el administrador lo despacha justo ahora.
            pedido = Pedido.objects.select_for_update().get(pk=self.pk)
            if not pedido.puede_cancelarse():
                if pedido.estado == self.Estado.CANCELADO:
                    raise ValidationError("Este pedido ya estaba cancelado.")
                raise ValidationError("Este pedido ya se envió y no se puede cancelar.")

            for detalle in pedido.detalles.all():
                if detalle.variante_id:
                    VarianteProducto.objects.filter(pk=detalle.variante_id).update(
                        stock=F('stock') + detalle.cantidad
                    )

            pedido.estado = self.Estado.CANCELADO
            pedido.save(update_fields=['estado'])

        self.estado = pedido.estado

    def marcar_entregado(self):
        """Botón "Marcar entregado"."""
        self.estado = self.Estado.ENTREGADO
        self.fecha_entrega = timezone.now()
        if not self.fecha_envio:
            self.fecha_envio = self.fecha_entrega
        self.save(update_fields=['estado', 'fecha_entrega', 'fecha_envio'])

    @classmethod
    def crear_desde_carrito(cls, usuario, telefono, ciudad, distrito, direccion, metodo_pago):
        """Convierte el carrito del usuario en un pedido.

        Todo ocurre junto: se crea el pedido con sus detalles, se descuenta el stock,
        se vacía el carrito y se guardan los datos de contacto en el perfil.
        Si algo falla (método inválido, carrito vacío, falta de stock) lanza
        ValidationError y no queda nada a medias.
        """
        metodo = cls.METODOS_PAGO.get(metodo_pago)
        if metodo is None:
            raise ValidationError("Elegí un método de pago válido.")

        with transaction.atomic():
            items = list(usuario.carrito.items.select_related('variante__producto'))
            if not items:
                raise ValidationError("Tu carrito está vacío.")
            for item in items:
                if item.cantidad > item.variante.stock:
                    raise ValidationError(f"No hay stock suficiente de {item.variante.producto.nombre}.")

            pedido = cls.objects.create(
                usuario=usuario,
                cliente_nombre=usuario.get_full_name() or usuario.username,
                cliente_email=usuario.email,
                direccion_envio=f"Tel. {telefono} · {direccion}, {distrito}, {ciudad}"[:200],
                metodo_pago=metodo,
            )
            for item in items:
                variante = item.variante
                DetallePedido.objects.create(
                    pedido=pedido,
                    variante=variante,
                    nombre_producto=variante.producto.nombre,
                    talle=variante.talle,
                    cantidad=item.cantidad,
                    precio_unitario=variante.producto.precio,
                )
                variante.stock -= item.cantidad
                variante.save(update_fields=['stock'])
            pedido.actualizar_total()
            usuario.carrito.items.all().delete()

            perfil = usuario.perfil
            perfil.telefono = telefono
            perfil.ciudad = ciudad
            perfil.direccion = direccion
            perfil.save(update_fields=['telefono', 'ciudad', 'direccion'])

        return pedido

    def __str__(self):
        return f"Pedido {self.codigo} - {self.cliente_nombre}"


class DetallePedido(models.Model):
    pedido = models.ForeignKey(Pedido, on_delete=models.CASCADE, related_name='detalles')
    variante = models.ForeignKey(VarianteProducto, on_delete=models.SET_NULL, null=True, blank=True)
    nombre_producto = models.CharField(max_length=100)
    talle = models.CharField(max_length=10)
    color = models.CharField(max_length=30, blank=True)
    cantidad = models.PositiveIntegerField(default=1)
    precio_unitario = models.DecimalField(max_digits=12, decimal_places=2)

    def subtotal(self):
        return self.precio_unitario * self.cantidad

    def __str__(self):
        return f"{self.cantidad}x {self.nombre_producto} ({self.talle}) - Pedido {self.pedido.codigo}"


# 4. CONTACTO
class ConsultaContacto(models.Model):
    nombre = models.CharField(max_length=80)
    email = models.EmailField()
    mensaje = models.TextField()
    fecha = models.DateTimeField(auto_now_add=True)
    leido = models.BooleanField(default=False)

    def __str__(self):
        return f"Mensaje de {self.nombre} ({self.email})"


# 4.b RESPUESTAS DEL ADMINISTRADOR A UNA CONSULTA (llegan al correo del cliente y, si tiene cuenta, a su perfil)
class RespuestaConsulta(models.Model):
    consulta = models.ForeignKey(ConsultaContacto, on_delete=models.CASCADE, related_name='respuestas')
    autor = models.ForeignKey(
        User,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='respuestas_enviadas',
    )
    mensaje = models.TextField(max_length=1000)
    fecha = models.DateTimeField(auto_now_add=True)
    # False hasta que el cliente abre su perfil y la ve.
    leida = models.BooleanField(default=False)

    class Meta:
        ordering = ['fecha', 'pk']
        verbose_name = 'Respuesta a consulta'
        verbose_name_plural = 'Respuestas a consultas'

    def __str__(self):
        return f"Respuesta a {self.consulta.nombre} ({self.fecha:%d/%m/%Y})"


# 5. SEÑALES (CREACIÓN AUTOMÁTICA DE CARRITO Y PERFIL)
@receiver(post_save, sender=User)
def crear_perfil_y_carrito_usuario(sender, instance, created, **kwargs):
    if created:
        Usuario.objects.create(usuario=instance)
        Carrito.objects.create(usuario=instance)


# 6. PRESENCIA: al iniciar sesión queda activo, al cerrar sesión queda inactivo al instante
@receiver(user_logged_in)
def marcar_usuario_activo(sender, user, **kwargs):
    Usuario.objects.filter(usuario=user).update(ultima_actividad=timezone.now())


@receiver(user_logged_out)
def marcar_usuario_inactivo(sender, user, **kwargs):
    if user is not None:
        Usuario.objects.filter(usuario=user).update(ultima_actividad=None)