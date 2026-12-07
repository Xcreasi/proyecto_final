# Cliente/control_actividad_cliente.py
# Anota cada vez que un usuario con sesión iniciada hace algo en la página,
# para saber si está activo (dentro de la página) o inactivo.

from datetime import timedelta

from django.db.models import Q
from django.utils import timezone

from Cliente.models import Usuario


class ControlActividadCliente:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        user = getattr(request, 'user', None)
        if user is not None and user.is_authenticated:
            ahora = timezone.now()
            # Se escribe como mucho una vez por minuto para no recargar la base de datos.
            Usuario.objects.filter(usuario=user).filter(
                Q(ultima_actividad__isnull=True) | Q(ultima_actividad__lt=ahora - timedelta(seconds=60))
            ).update(ultima_actividad=ahora)
        return self.get_response(request)
