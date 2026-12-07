import re

from django import forms
from django.contrib.auth import get_user_model, password_validation
from django.contrib.auth.forms import AuthenticationForm
from django.core.exceptions import ValidationError

from Cliente.models import ConsultaContacto, ItemCarrito, Pedido, Usuario


class RegistroClienteForm(forms.ModelForm):
    email = forms.EmailField(required=True)
    password = forms.CharField(
        label="Contraseña",
        strip=False,
        widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
    )
    password2 = forms.CharField(
        label="Repetir contraseña",
        strip=False,
        widget=forms.PasswordInput(attrs={"autocomplete": "new-password"}),
    )

    class Meta:
        model = get_user_model()
        fields = ("username", "email")
        widgets = {
            "username": forms.TextInput(attrs={"autocomplete": "username"}),
            "email": forms.EmailInput(attrs={"autocomplete": "email"}),
        }

    def clean_username(self):
        username = self.cleaned_data["username"].strip()
        user_model = get_user_model()
        if user_model.objects.filter(username__iexact=username).exclude(pk=self.instance.pk).exists():
            raise forms.ValidationError("Ya existe una cuenta con ese nombre.")
        return username

    def clean_email(self):
        email = self.cleaned_data["email"].strip().lower()
        user_model = get_user_model()
        if user_model.objects.filter(email__iexact=email).exclude(pk=self.instance.pk).exists():
            raise forms.ValidationError("Ya existe una cuenta con ese correo.")
        return email

    def clean(self):
        cleaned_data = super().clean()
        password = cleaned_data.get("password")
        password2 = cleaned_data.get("password2")
        if password and password2 and password != password2:
            self.add_error("password2", "Las contraseñas no coinciden.")
        if password:
            user = self.instance
            user.username = cleaned_data.get("username", "")
            user.email = cleaned_data.get("email", "")
            try:
                password_validation.validate_password(password, user=user)
            except ValidationError as error:
                self.add_error("password", error)
        return cleaned_data

    def save(self, commit=True):
        usuario = super().save(commit=False)
        usuario.set_password(self.cleaned_data["password"])
        if commit:
            usuario.save()
        return usuario


class InicioSesionClienteForm(AuthenticationForm):
    email = forms.EmailField(required=False)

    def clean(self):
        cleaned_data = super().clean()
        email = cleaned_data.get("email", "").strip()
        user = getattr(self, "get_user", lambda: None)()
        if email and user and user.email and email.lower() != user.email.lower():
            raise forms.ValidationError("El correo electrónico no coincide con esta cuenta.")
        return cleaned_data


class PerfilClienteForm(forms.ModelForm):
    class Meta:
        model = Usuario
        fields = ("telefono", "direccion", "ciudad", "codigo_postal")
        widgets = {
            "telefono": forms.TextInput(attrs={"autocomplete": "tel"}),
            "direccion": forms.TextInput(attrs={"autocomplete": "street-address"}),
            "ciudad": forms.TextInput(attrs={"autocomplete": "address-level2"}),
            "codigo_postal": forms.TextInput(attrs={"autocomplete": "postal-code"}),
        }


class DatosPerfilForm(forms.ModelForm):
    """Edición de teléfono, ciudad y dirección desde la pestaña Perfil.

    Los tres campos son opcionales (se pueden dejar vacíos) y respetan los
    mismos largos máximos que el formulario de datos de entrega. No toca el
    código postal ni el resto del perfil.
    """

    telefono = forms.CharField(
        max_length=20,
        required=False,
        error_messages={"max_length": "El teléfono es demasiado largo."},
    )
    ciudad = forms.CharField(
        max_length=40,
        required=False,
        error_messages={"max_length": "La ciudad es demasiado larga."},
    )
    direccion = forms.CharField(
        max_length=80,
        required=False,
        error_messages={"max_length": "La dirección es demasiado larga."},
    )

    class Meta:
        model = Usuario
        fields = ("telefono", "ciudad", "direccion")

    def clean_telefono(self):
        telefono = self.cleaned_data["telefono"].strip()
        if telefono and not re.fullmatch(r"[0-9+()\s-]{6,20}", telefono):
            raise forms.ValidationError(
                "Ingresá un teléfono válido (solo números, espacios, + o guiones)."
            )
        return telefono


class ItemCarritoForm(forms.ModelForm):
    class Meta:
        model = ItemCarrito
        fields = ("variante", "cantidad")

    def clean_cantidad(self):
        cantidad = self.cleaned_data["cantidad"]
        if cantidad < 1:
            raise forms.ValidationError("La cantidad debe ser al menos 1.")
        return cantidad


class PedidoCheckoutForm(forms.ModelForm):
    class Meta:
        model = Pedido
        fields = (
            "cliente_nombre",
            "cliente_email",
            "direccion_envio",
            "metodo_pago",
            "tarjeta_ultimos4",
        )
        widgets = {
            "cliente_nombre": forms.TextInput(attrs={"autocomplete": "name"}),
            "cliente_email": forms.EmailInput(attrs={"autocomplete": "email"}),
            "direccion_envio": forms.TextInput(attrs={"autocomplete": "street-address"}),
        }

    def clean_cliente_nombre(self):
        nombre = self.cleaned_data["cliente_nombre"].strip()
        if not nombre:
            raise forms.ValidationError("El nombre no puede estar vacío.")
        return nombre

    def clean_direccion_envio(self):
        direccion = self.cleaned_data["direccion_envio"].strip()
        if not direccion:
            raise forms.ValidationError("Ingresá una dirección de envío.")
        return direccion

    def clean_tarjeta_ultimos4(self):
        ultimos4 = self.cleaned_data["tarjeta_ultimos4"].strip()
        if ultimos4 and (not ultimos4.isdigit() or len(ultimos4) != 4):
            raise forms.ValidationError("Ingresá exactamente los últimos 4 dígitos.")
        return ultimos4


class DatosEntregaForm(forms.Form):
    """Datos de entrega y método de pago que llegan al confirmar la compra."""

    telefono = forms.CharField(
        max_length=20,
        error_messages={
            "required": "Ingresá tu teléfono.",
            "max_length": "El teléfono es demasiado largo.",
        },
    )
    ciudad = forms.CharField(
        max_length=40,
        error_messages={
            "required": "Ingresá tu ciudad.",
            "max_length": "La ciudad es demasiado larga.",
        },
    )
    distrito = forms.CharField(
        max_length=40,
        error_messages={
            "required": "Ingresá tu distrito.",
            "max_length": "El distrito es demasiado largo.",
        },
    )
    direccion = forms.CharField(
        max_length=80,
        error_messages={
            "required": "Ingresá tu dirección.",
            "max_length": "La dirección es demasiado larga.",
        },
    )
    metodo_pago = forms.ChoiceField(
        choices=list(Pedido.METODOS_PAGO.items()),
        error_messages={
            "required": "Elegí un método de pago.",
            "invalid_choice": "Elegí un método de pago válido.",
        },
    )

    def clean_telefono(self):
        telefono = self.cleaned_data["telefono"].strip()
        if not re.fullmatch(r"[0-9+()\s-]{6,20}", telefono):
            raise forms.ValidationError(
                "Ingresá un teléfono válido (solo números, espacios, + o guiones)."
            )
        return telefono


class ConsultaContactoForm(forms.ModelForm):
    class Meta:
        model = ConsultaContacto
        fields = ("nombre", "email", "mensaje")
        widgets = {
            "nombre": forms.TextInput(attrs={
                "class": "form-control",
                "placeholder": "Tu nombre y apellido",
                "autocomplete": "name",
            }),
            "email": forms.EmailInput(attrs={
                "class": "form-control",
                "placeholder": "tu_correo@ejemplo.com",
                "autocomplete": "email",
            }),
            "mensaje": forms.Textarea(attrs={
                "class": "form-control",
                "rows": 5,
                "placeholder": "Escribí tu consulta acá...",
            }),
        }

    def clean_nombre(self):
        nombre = self.cleaned_data["nombre"].strip()
        if not nombre:
            raise forms.ValidationError("El nombre no puede estar vacío.")
        return nombre

    def clean_mensaje(self):
        mensaje = self.cleaned_data["mensaje"].strip()
        if not mensaje:
            raise forms.ValidationError("Escribí el mensaje que querés enviar.")
        return mensaje