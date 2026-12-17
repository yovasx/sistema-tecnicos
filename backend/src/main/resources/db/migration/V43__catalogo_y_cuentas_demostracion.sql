-- Ampliación de demostración local. No reemplaza cuentas, coberturas ni precios existentes.
INSERT INTO orders.categorias_servicio(nombre,descripcion)
VALUES
 ('Carpintería','Reparación y ajuste de puertas, muebles y estructuras de madera.'),
 ('Cerrajería','Mantenimiento de cerraduras y mecanismos de acceso autorizados.'),
 ('Pintura','Preparación y pintura de superficies interiores y exteriores.'),
 ('Albañilería','Reparaciones menores de muros, revestimientos y pisos.'),
 ('Electrodomésticos','Diagnóstico y mantenimiento de equipos domésticos.'),
 ('Redes y soporte informático','Instalación y diagnóstico de redes y equipos informáticos.'),
 ('Soldadura','Reparación de piezas y estructuras metálicas.')
ON CONFLICT(nombre) DO NOTHING;

INSERT INTO billing.tarifas(categoria_id,tarifa_visita,tarifa_hora,recargo_urgencia_pct,moneda)
SELECT c.id,50,80,30,'BOB' FROM orders.categorias_servicio c
WHERE c.nombre IN ('Carpintería','Cerrajería','Pintura','Albañilería','Electrodomésticos','Redes y soporte informático','Soldadura')
AND NOT EXISTS(SELECT 1 FROM billing.tarifas t WHERE t.categoria_id=c.id);
INSERT INTO billing.comisiones(categoria_id,porcentaje)
SELECT c.id,15 FROM orders.categorias_servicio c
WHERE NOT EXISTS(SELECT 1 FROM billing.comisiones t WHERE t.categoria_id=c.id);

-- Dominios .invalid reservados: no son destinatarios reales. Mailpit captura correo local.
CREATE TEMP TABLE nuevas_cuentas_demo(id BIGINT PRIMARY KEY) ON COMMIT DROP;
WITH nuevas AS (
 INSERT INTO identity.usuarios(rol,nombre,apellido,email,telefono,password_hash,tipo_cliente,razon_social,nit)
 SELECT v.rol::identity.rol_usuario,v.nombre,'Demostración',v.email,v.telefono,
 '$2a$10$w3cjHPuZ3yLyH7/X0g4ukuQFErMMOrtLm8tKTK8HtEdV7uQIeCYHG',
 v.tipo::identity.tipo_cliente,v.razon,v.nit
 FROM (VALUES
 ('cliente','Ana','ana@demo.fixly.invalid','+591 70000101','persona',NULL,NULL),
 ('cliente','Luis','luis@demo.fixly.invalid','+591 70000102','persona',NULL,NULL),
 ('cliente','Paola','paola@demo.fixly.invalid','+591 70000103','persona',NULL,NULL),
 ('cliente','Responsable Taller','taller@demo.fixly.invalid','+591 70000104','empresa','Taller Demostración S.R.L.','990000000101'),
 ('cliente','Responsable Oficina','oficina@demo.fixly.invalid','+591 70000105','empresa','Oficina Demostración S.R.L.','990000000102'),
 ('tecnico','Carla','carla@demo.fixly.invalid','+591 70000106','persona',NULL,NULL),
 ('tecnico','Miguel','miguel@demo.fixly.invalid','+591 70000107','persona',NULL,NULL),
 ('tecnico','Sofía','sofia@demo.fixly.invalid','+591 70000108','persona',NULL,NULL),
 ('tecnico','Pablo','pablo@demo.fixly.invalid','+591 70000109','persona',NULL,NULL),
 ('cliente','Recuperación','recuperacion@demo.fixly.invalid','+591 70000110','persona',NULL,NULL)
 ) v(rol,nombre,email,telefono,tipo,razon,nit)
 WHERE NOT EXISTS(SELECT 1 FROM identity.usuarios u WHERE lower(u.email)=v.email)
 AND (v.nit IS NULL OR NOT EXISTS(SELECT 1 FROM identity.usuarios u WHERE u.nit=v.nit))
 RETURNING id
)
INSERT INTO nuevas_cuentas_demo SELECT id FROM nuevas;

CREATE TABLE admin_svc.cuentas_demo (
 usuario_id BIGINT PRIMARY KEY REFERENCES identity.usuarios(id)
);
INSERT INTO admin_svc.cuentas_demo SELECT id FROM nuevas_cuentas_demo;

-- Personal ficticio prehabilitado exclusivamente para la demo, no revisión documental real.
INSERT INTO identity.perfiles_tecnico(usuario_id,estado_validacion,disponibilidad,
 estado_expediente,expediente_requerido,nivel)
SELECT u.id,'aprobado','disponible','aprobado',FALSE,0
FROM identity.usuarios u JOIN nuevas_cuentas_demo n ON n.id=u.id WHERE u.rol='tecnico';
INSERT INTO identity.tecnico_especialidades(tecnico_id,categoria_id)
SELECT u.id,c.id FROM identity.usuarios u JOIN nuevas_cuentas_demo n ON n.id=u.id
JOIN (VALUES
 ('carla@demo.fixly.invalid','Carpintería'),('carla@demo.fixly.invalid','Cerrajería'),
 ('miguel@demo.fixly.invalid','Pintura'),('miguel@demo.fixly.invalid','Albañilería'),
 ('sofia@demo.fixly.invalid','Electrodomésticos'),('sofia@demo.fixly.invalid','Redes y soporte informático'),
 ('pablo@demo.fixly.invalid','Soldadura'),('pablo@demo.fixly.invalid','Plomería'),
 ('pablo@demo.fixly.invalid','Electricidad')
) v(email,categoria) ON v.email=u.email
JOIN orders.categorias_servicio c ON c.nombre=v.categoria;
INSERT INTO geo.zonas_cobertura(tecnico_id,nombre_zona,poligono,centro,radio_metros)
SELECT u.id,'DEMO · La Paz centro (5 km)',
 ST_Buffer(ST_SetSRID(ST_MakePoint(-68.135,-16.50),4326)::geography,5000),
 ST_SetSRID(ST_MakePoint(-68.135,-16.50),4326)::geography,5000
FROM identity.usuarios u JOIN nuevas_cuentas_demo n ON n.id=u.id WHERE u.rol='tecnico';

INSERT INTO identity.sucursales_cliente(cliente_id,nombre,referencia)
SELECT u.id,'Sede DEMO','Referencia ficticia de demostración, La Paz centro.'
FROM identity.usuarios u JOIN nuevas_cuentas_demo n ON n.id=u.id WHERE u.tipo_cliente='empresa';
INSERT INTO orders.equipos_cliente(cliente_id,sucursal_id,nombre,marca,modelo,identificador)
SELECT u.id,s.id,'Equipo DEMO','Ejemplo','Modelo de demostración','DEMO-'||u.id
FROM identity.usuarios u JOIN nuevas_cuentas_demo n ON n.id=u.id
LEFT JOIN identity.sucursales_cliente s ON s.cliente_id=u.id
WHERE u.rol='cliente' AND u.email<>'recuperacion@demo.fixly.invalid';
