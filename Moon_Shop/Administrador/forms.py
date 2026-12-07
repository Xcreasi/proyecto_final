from django import forms
from django.contrib.auth import get_user_model, password_validation
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import Q
from django.forms import inlineformset_factory

from Administrador.models import (
    Banner,
    Categoria,
    Producto,
    RecuperacionPedido,
    VarianteProducto,
)


class ProductoForm(forms.ModelForm):
    clear_imagen = forms.BooleanField(required=False)
    stock = forms.IntegerField(
        required=False,
        min_value=0,
        initial=0,
        widget=forms.NumberInput(
            attrs={"class": "admin-field mt-1", "min": "0", "step": "1"}
        ),
    )
    estado = forms.ChoiceField(
        required=False,
        choices=(
            ("En Venta", "En Venta"),
            ("Poco Stock", "Poco Stock"),
            ("Agotado", "Agotado"),
        ),
        widget=forms.Select(attrs={"class": "admin-field mt-1"}),
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.fields["categoria"].required = False
        self.fields["nombre"].strip = True
        self.fields["precio"].min_value = 0
        self.fields["precio"].widget.attrs.update({"min": "0", "step": "0.01"})
        if self.instance.pk:
            stock = self.instance.stock_total()
            self.initial["stock"] = stock
            self.initial["estado"] = self.instance.estado()
        else:
            self.initial.setdefault("estado", "En Venta")

    class Meta:
        model = Producto
        fields = ("sku", "nombre", "categoria", "precio", "descripcion", "imagen")
        widgets = {
            "sku": forms.TextInput(
                attrs={
                    "class": "admin-field mt-1",
                    "inputmode": "numeric",
                    "pattern": "[0-9]+",
                    "title": "El SKU solo puede contener números.",
                }
            ),
            "nombre": forms.TextInput(attrs={"class": "admin-field mt-1"}),
            "categoria": forms.Select(attrs={"class": "admin-field mt-1"}),
            "precio": forms.NumberInput(attrs={"class": "admin-field mt-1", "min": "0", "step": "1"}),
            "descripcion": forms.Textarea(attrs={"class": "admin-field mt-1", "rows": 3}),
            "imagen": forms.ClearableFileInput(
                attrs={
                    "class": "admin-field mt-1",
                    "accept": "image/jpeg,image/png,image/webp",
                }
            ),
        }

    def clean_imagen(self):
        imagen = self.cleaned_data.get("imagen")
        if not imagen or not hasattr(imagen, "content_type"):
            return imagen
        if imagen.name.rsplit(".", 1)[-1].lower() not in {"jpg", "jpeg", "png", "webp"}:
            raise forms.ValidationError("La imagen debe ser JPG, PNG o WebP.")
        if imagen.size > 8 * 1024 * 1024:
            raise forms.ValidationError("La imagen no puede superar los 8 MB.")
        return imagen

    def clean_sku(self):
        sku = self.cleaned_data["sku"].strip()
        if not sku.isascii() or not sku.isdigit():
            raise forms.ValidationError("El SKU solo puede contener números.")
        return sku

    def clean_nombre(self):
        nombre = self.cleaned_data["nombre"].strip()
        if not nombre:
            raise forms.ValidationError("El nombre del producto no puede estar vacío.")
        return nombre

    def clean_precio(self):
        precio = self.cleaned_data["precio"]
        if precio < 0:
            raise forms.ValidationError("El precio no puede ser negativo.")
        return precio

    def clean(self):
        cleaned_data = super().clean()
        if cleaned_data.get("clear_imagen") and not self.files.get("imagen"):
            cleaned_data["imagen"] = None
        return cleaned_data

    def save(self, commit=True):
        imagen_anterior = self.instance.imagen
        limpiar_imagen = self.cleaned_data.get("clear_imagen") and not self.cleaned_data.get("imagen")
        if limpiar_imagen:
            self.instance.imagen = None
        producto = super().save(commit=commit)
        if commit and limpiar_imagen:
            producto.imagen = None
            producto.save(update_fields=["imagen"])
        if commit and limpiar_imagen and imagen_anterior:
            transaction.on_commit(lambda: imagen_anterior.delete(save=False))
        return producto


class CategoriaForm(forms.ModelForm):
    productos = forms.ModelMultipleChoiceField(
        queryset=Producto.objects.all(),
        required=False,
        label="Productos",
    )

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if self.instance.pk:
            self.fields["productos"].initial = self.instance.productos.all()

    def clean_nombre(self):
        nombre = self.cleaned_data["nombre"].strip()
        if not nombre:
            raise forms.ValidationError("El nombre de la categoría no puede estar vacío.")
        return nombre

    class Meta:
        model = Categoria
        fields = ("nombre", "productos")
        widgets = {
            "nombre": forms.TextInput(
                attrs={
                    "class": "admin-field mt-1",
                    "id": "categoryNameInput",
                    "maxlength": "60",
                }
            ),
        }


class VarianteProductoForm(forms.ModelForm):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        if not self.instance.pk:
            self.initial['color'] = ''
            self.initial['stock'] = ''

    def has_changed(self):
        if not self.instance.pk:
            talle = self.data.get(self.add_prefix("talle"), "").strip()
            color = self.data.get(self.add_prefix("color"), "").strip()
            stock = self.data.get(self.add_prefix("stock"), "")
            eliminar = self.data.get(self.add_prefix("DELETE"))
            if not talle and not color and stock in ("", "0") and not eliminar:
                return False
        return super().has_changed()

    class Meta:
        model = VarianteProducto
        fields = ("talle", "color", "stock")
        widgets = {
            "talle": forms.TextInput(attrs={"class": "product-field", "placeholder": "Único"}),
            "color": forms.TextInput(attrs={"class": "product-field", "placeholder": "Único"}),
            "stock": forms.NumberInput(attrs={"class": "product-field", "min": "0"}),
        }


VarianteProductoFormSet = inlineformset_factory(
    Producto,
    VarianteProducto,
    form=VarianteProductoForm,
    extra=1,
    can_delete=True,
)


class BannerForm(forms.ModelForm):
    def clean_nombre(self):
        nombre = self.cleaned_data["nombre"].strip()
        if not nombre:
            raise forms.ValidationError("El nombre del banner no puede estar vacío.")
        banners = Banner.objects.filter(nombre__iexact=nombre)
        if self.instance.pk:
            banners = banners.exclude(pk=self.instance.pk)
        if banners.exists():
            raise forms.ValidationError("Ya existe un banner con ese nombre.")
        return nombre

    class Meta:
        model = Banner
        fields = ("nombre", "descripcion", "descuento", "productos", "activo")
        widgets = {
            "nombre": forms.TextInput(attrs={"class": "admin-field mt-1", "maxlength": "60"}),
            "descripcion": forms.TextInput(attrs={"class": "admin-field mt-1", "maxlength": "160"}),
            "descuento": forms.NumberInput(attrs={"class": "admin-field mt-1", "min": "0", "max": "100"}),
        }


class AdminUserCreationForm(forms.Form):
    nombre = forms.CharField(max_length=80)
    correo = forms.EmailField(max_length=120)
    password = forms.CharField(strip=False, min_length=8)
    confirmar_password = forms.CharField(strip=False)

    def clean_nombre(self):
        return self.cleaned_data["nombre"].strip()

    def clean_correo(self):
        correo = self.cleaned_data["correo"].strip().lower()
        user_model = get_user_model()
        if user_model.objects.filter(
            Q(username__iexact=correo) | Q(email__iexact=correo)
        ).exists():
            raise forms.ValidationError("Ya existe una cuenta con ese correo.")
        return correo

    def clean(self):
        cleaned_data = super().clean()
        password = cleaned_data.get("password")
        confirmar_password = cleaned_data.get("confirmar_password")
        if password and confirmar_password and password != confirmar_password:
            self.add_error("confirmar_password", "Las contraseñas no coinciden.")
        if password:
            user_model = get_user_model()
            candidate = user_model(
                username=cleaned_data.get("correo", ""),
                email=cleaned_data.get("correo", ""),
                first_name=cleaned_data.get("nombre", ""),
            )
            try:
                password_validation.validate_password(password, user=candidate)
            except ValidationError as error:
                self.add_error("password", error)
        return cleaned_data

    def save(self):
        user_model = get_user_model()
        return user_model.objects.create_user(
            username=self.cleaned_data["correo"],
            email=self.cleaned_data["correo"],
            first_name=self.cleaned_data["nombre"],
            password=self.cleaned_data["password"],
        )


class RecuperacionPedidoForm(forms.ModelForm):
    class Meta:
        model = RecuperacionPedido
        fields = ("modo", "mensaje", "porcentaje", "alcance", "productos")

    def clean(self):
        cleaned_data = super().clean()
        modo = cleaned_data.get("modo")
        mensaje = cleaned_data.get("mensaje", "").strip()
        porcentaje = cleaned_data.get("porcentaje")
        alcance = cleaned_data.get("alcance")
        productos = cleaned_data.get("productos")

        if mensaje:
            cleaned_data["mensaje"] = mensaje
        if modo == RecuperacionPedido.Modo.RECORDATORIO and not mensaje:
            self.add_error("mensaje", "Escribí un mensaje para enviar el recordatorio.")
        if modo == RecuperacionPedido.Modo.DESCUENTO and porcentaje is None:
            self.add_error("porcentaje", "Ingresá un descuento entre 1 y 100.")
        if alcance == RecuperacionPedido.Alcance.PERSONALIZADO and not productos:
            self.add_error("productos", "Seleccioná al menos un producto o categoría.")
        return cleaned_data