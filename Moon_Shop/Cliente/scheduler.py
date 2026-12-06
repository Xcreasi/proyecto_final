import logging
import threading
from io import StringIO

from django.core.management import call_command
from django.db import close_old_connections

logger = logging.getLogger(__name__)
CHECK_INTERVAL_SECONDS = 60

_start_lock = threading.Lock()
_stop_event = threading.Event()
_started = False


def _process_due_accounts():
    close_old_connections()
    try:
        call_command(
            "procesar_eliminaciones_cuenta",
            stdout=StringIO(),
            stderr=StringIO(),
            verbosity=0,
        )
    except Exception:
        logger.exception("No se pudieron procesar las eliminaciones de cuentas vencidas.")
    finally:
        close_old_connections()


def _run_scheduler():
    while True:
        _process_due_accounts()
        _stop_event.wait(CHECK_INTERVAL_SECONDS)


def start_account_deletion_scheduler():
    global _started

    with _start_lock:
        if _started:
            return
        _started = True
        thread = threading.Thread(
            target=_run_scheduler,
            name="cliente-account-deletion-scheduler",
            daemon=True,
        )
        thread.start()
