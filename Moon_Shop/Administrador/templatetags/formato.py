from decimal import Decimal, InvalidOperation

from django import template

register = template.Library()


@register.filter
def moneda_ar(value):
    try:
        return f"{Decimal(str(value)):,.0f}".replace(",", ".")
    except (InvalidOperation, TypeError, ValueError):
        return value
