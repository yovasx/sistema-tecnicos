package com.tecnicos.tecnicos_backend.geo.infrastructure;

import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.json.JsonMapper;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.atomic.AtomicReference;
import static org.assertj.core.api.Assertions.*;

class ProveedorRutasTest {
    static final ProveedorRutas.Punto ORIGEN=new ProveedorRutas.Punto(-16.496,-68.139);
    static final ProveedorRutas.Punto DESTINO=new ProveedorRutas.Punto(-16.5,-68.135);
    @Test void convierte_geojson_sin_intercambiar_latitud_longitud() throws Exception {
        var ruta=new AtomicReference<String>();
        var servidor=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        servidor.createContext("/",e-> {
            ruta.set(e.getRequestURI().toString());
            byte[] cuerpo="""
                {"code":"Ok","routes":[{"distance":900,"duration":150,"geometry":{"type":"LineString",
                "coordinates":[[-68.139,-16.496],[-68.135,-16.5]]}}]}
                """.getBytes(StandardCharsets.UTF_8);
            e.sendResponseHeaders(200,cuerpo.length);
            try(var salida=e.getResponseBody()) { salida.write(cuerpo); }
        });
        servidor.start();
        try {
            var p=new ProveedorRutas("http://127.0.0.1:"+servidor.getAddress().getPort(),new JsonMapper());
            var r=p.calcular(ORIGEN,DESTINO);
            assertThat(r.puntos()).containsExactly(ORIGEN,DESTINO);
            assertThat(ruta.get()).contains("/driving/-68.139000,-16.496000;-68.135000,-16.500000");
            assertThat(r.distanciaMetros()).isEqualTo(900);
        } finally { servidor.stop(0); }
    }
    @Test void errores_del_proveedor_no_filtran_url_ni_coordenadas() throws Exception {
        var servidor=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        servidor.createContext("/",e-> { e.sendResponseHeaders(302,-1); e.close(); });
        servidor.start();
        try {
            var p=new ProveedorRutas("http://127.0.0.1:"+servidor.getAddress().getPort(),new JsonMapper());
            assertThatThrownBy(()->p.calcular(ORIGEN,DESTINO)).hasMessageContaining("GPS sigue disponible")
                .hasMessageNotContaining("-68.139").hasMessageNotContaining("http://");
        } finally { servidor.stop(0); }
    }
    @Test void proveedor_desactivado_no_hace_peticion() {
        assertThatThrownBy(()->new ProveedorRutas("",new JsonMapper()).calcular(ORIGEN,DESTINO))
            .hasMessageContaining("no está configurada");
    }
    @Test void rechaza_geometrias_ajenas_importes_negativos_y_tipos_incorrectos() throws Exception {
        var contenido=new AtomicReference<String>();
        var servidor=HttpServer.create(new InetSocketAddress("127.0.0.1",0),0);
        servidor.createContext("/",e-> {
            byte[] cuerpo=contenido.get().getBytes(StandardCharsets.UTF_8);
            e.sendResponseHeaders(200,cuerpo.length);
            try(var salida=e.getResponseBody()) { salida.write(cuerpo); }
        });
        servidor.start();
        try {
            var p=new ProveedorRutas("http://127.0.0.1:"+servidor.getAddress().getPort(),new JsonMapper());
            for(String cuerpo:java.util.List.of(
                "{\"code\":\"NoRoute\",\"routes\":[]}",
                "{\"code\":\"Ok\",\"routes\":[{\"distance\":900,\"duration\":150,\"geometry\":{\"type\":\"LineString\",\"coordinates\":[[0,0],[1,1]]}}]}",
                "{\"code\":\"Ok\",\"routes\":[{\"distance\":-1,\"duration\":150,\"geometry\":{\"type\":\"LineString\",\"coordinates\":[[-68.139,-16.496],[-68.135,-16.5]]}}]}",
                "{\"code\":\"Ok\",\"routes\":[{\"distance\":\"900\",\"duration\":150,\"geometry\":{\"type\":\"LineString\",\"coordinates\":[[-68.139,-16.496],[-68.135,-16.5]]}}]}",
                "{\"code\":\"Ok\",\"routes\":[{\"distance\":900,\"duration\":150,\"geometry\":{\"type\":\"LineString\",\"coordinates\":[[-68.139,91],[-68.135,-16.5]]}}]}"
            )) {
                contenido.set(cuerpo);
                assertThatThrownBy(()->p.calcular(ORIGEN,DESTINO)).hasMessageContaining("GPS sigue disponible");
            }
        } finally { servidor.stop(0); }
    }
}
