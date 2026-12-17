-- Solo metadatos; nunca contraseña, contenido del respaldo ni credenciales de conexión.
CREATE TABLE admin_svc.auditoria_respaldos (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    actor_id BIGINT NOT NULL REFERENCES identity.usuarios(id),
    resultado TEXT NOT NULL CHECK(resultado IN ('iniciado','generado','fallido')),
    bytes BIGINT,
    creado_en TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp()
);
