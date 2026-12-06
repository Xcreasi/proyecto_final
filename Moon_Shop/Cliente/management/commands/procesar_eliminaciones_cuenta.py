from django.core.management.base import BaseCommand

from Cliente.models import Usuario


class Command(BaseCommand):
    help = "Elimina las cuentas de cliente cuyo plazo de eliminación venció."

    def handle(self, *args, **options):
        eliminados = Usuario.eliminar_cuentas_vencidas()
        self.stdout.write(self.style.SUCCESS(f"Se eliminaron {eliminados} cuentas vencidas."))
