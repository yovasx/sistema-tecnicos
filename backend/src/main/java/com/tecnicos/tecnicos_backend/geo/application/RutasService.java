package com.tecnicos.tecnicos_backend.geo.application;

import com.tecnicos.tecnicos_backend.geo.infrastructure.ProveedorRutas;
import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import java.time.Instant;
import java.util.HashMap;
import java.util.Map;

@Service
public class RutasService {
    private final SeguimientoService seguimiento;
    private final JdbcTemplate jdbc;
    private final ProveedorRutas proveedor;
    // Solo límites por cuenta; no se almacenan coordenadas ni rutas.
    private final Map<Long,Instant> consultas=new HashMap<>();
    public RutasService(SeguimientoService seguimiento,JdbcTemplate jdbc,ProveedorRutas proveedor) {
        this.seguimiento=seguimiento; this.jdbc=jdbc; this.proveedor=proveedor;
    }
    private record Destino(long visita,ProveedorRutas.Punto punto) {}
    private Destino destino(long usuario,long orden) {
        var filas=jdbc.query("""
            SELECT v.id,ST_Y(o.ubicacion_cliente::geometry),ST_X(o.ubicacion_cliente::geometry)
            FROM orders.ordenes_servicio o JOIN orders.visitas v ON v.orden_id=o.id AND v.estado='en_camino'
            WHERE o.id=? AND (o.cliente_id=? OR o.tecnico_id=?)
            """,(r,n)->new Destino(r.getLong(1),new ProveedorRutas.Punto(r.getDouble(2),r.getDouble(3))),orden,usuario,usuario);
        if(filas.isEmpty()) throw sinTrayecto();
        return filas.getFirst();
    }
    public ProveedorRutas.Ruta calcular(SeguimientoService.Acceso acceso,boolean consentimiento) {
        long usuario=acceso.usuario(),orden=acceso.orden();
        var vista=seguimiento.consultar(acceso); // Versión y expiración originales del JWT, antes del proveedor.
        if(!consentimiento) throw new ApiException(HttpStatus.BAD_REQUEST,"CONSENTIMIENTO_RUTA",
            "Autoriza el envío del origen y el destino al proveedor de rutas.");
        if(!"en_camino".equals(vista.estado())||!vista.vigente()||vista.posicion()==null) throw sinTrayecto();
        var destino=destino(usuario,orden);
        var autorizado=new SeguimientoService.Acceso(usuario,orden,acceso.version(),acceso.vence(),destino.visita());
        synchronized(consultas) {
            var ahora=Instant.now();
            consultas.entrySet().removeIf(e->e.getValue().isBefore(ahora.minusSeconds(30)));
            if(consultas.containsKey(usuario)||consultas.size()>=2000)
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS,"LIMITE_RUTAS","Espera 30 segundos antes de recalcular la ruta.");
            consultas.put(usuario,ahora);
        }
        var origen=vista.posicion();
        var ruta=proveedor.calcular(new ProveedorRutas.Punto(origen.latitud(),origen.longitud()),destino.punto());
        // La llamada de red no mantiene una transacción ni permite devolver una ruta de una visita cerrada.
        var despues=seguimiento.consultar(autorizado);
        if(!"en_camino".equals(despues.estado())||!despues.vigente()||destino(usuario,orden).visita()!=destino.visita())
            throw sinTrayecto();
        return ruta;
    }
    private static ApiException sinTrayecto() {
        return new ApiException(HttpStatus.CONFLICT,"RUTA_SIN_TRAYECTO",
            "Para calcular la ruta necesitas una visita en trayecto y una ubicación reciente del técnico.");
    }
}
