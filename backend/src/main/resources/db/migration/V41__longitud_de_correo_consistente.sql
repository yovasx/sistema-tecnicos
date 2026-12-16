-- El usuario conserva VARCHAR(150). Rechazar una solicitud incompatible antes
-- de emitir un código, también si se invoca la función desde SQL.
ALTER TABLE identity.cambios_correo
    ADD CONSTRAINT cambios_correo_longitud_check
    CHECK (length(correo_anterior)<=150 AND length(correo_nuevo)<=150);
