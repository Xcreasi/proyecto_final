import os
import sys

from django.apps import AppConfig


class ClienteConfig(AppConfig):
    name = 'Cliente'

    def ready(self):
        argv = sys.argv[1:]
        if "runserver" in argv:
            if "--noreload" not in argv and os.environ.get("RUN_MAIN") != "true":
                return
        elif os.path.basename(sys.argv[0]).lower() == "manage.py":
            return

        from Cliente.scheduler import start_account_deletion_scheduler

        start_account_deletion_scheduler()
