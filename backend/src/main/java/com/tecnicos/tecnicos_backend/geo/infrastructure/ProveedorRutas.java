package com.tecnicos.tecnicos_backend.geo.infrastructure;

import com.tecnicos.tecnicos_backend.shared.web.ApiException;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Component;
import tools.jackson.databind.ObjectMapper;
import java.net.HttpURLConnection;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;

/** OSRM compatible. La URL es configuración del servidor, nunca entrada del usuario. */
@Component
public class ProveedorRutas {
    private final String base;
    private final ObjectMapper json;
    public ProveedorRutas(@Value("${app.rutas.url}") String base, ObjectMapper json) {
        this.base=base.replaceAll("/+$",""); this.json=json;
    }
    public record Punto(double latitud,double longitud) {}
    public record Ruta(List<Punto> puntos,double distanciaMetros,double duracionSegundos) {}

    public Ruta calcular(Punto origen,Punto destino) {
        if(base.isBlank()) throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,"RUTAS_DESACTIVADAS",
            "La ruta por calles no está configurada. El seguimiento GPS sigue disponible.");
        HttpURLConnection conexion=null;
        try {
            String puntos=String.format(Locale.ROOT,"%.6f,%.6f;%.6f,%.6f",
                origen.longitud(),origen.latitud(),destino.longitud(),destino.latitud());
            conexion=(HttpURLConnection)URI.create(base+"/route/v1/driving/"+puntos
                +"?overview=full&geometries=geojson&steps=false&radiuses=300;300").toURL().openConnection();
            conexion.setInstanceFollowRedirects(false);
            conexion.setConnectTimeout(3000); conexion.setReadTimeout(6000);
            conexion.setRequestProperty("Accept","application/json");
            conexion.setRequestProperty("User-Agent","Fixly/0.3 (ruta solicitada por participante)");
            if(conexion.getResponseCode()!=200) throw new IllegalStateException();
            if(conexion.getContentLengthLong()>512000) throw new IllegalStateException();
            byte[] cuerpo;
            try(var entrada=conexion.getInputStream()) { cuerpo=entrada.readNBytes(512001); }
            if(cuerpo.length>512000) throw new IllegalStateException();
            var respuesta=json.readTree(cuerpo);
            if(!"Ok".equals(respuesta.path("code").asString())) throw new IllegalStateException();
            var ruta=respuesta.path("routes").path(0);
            if(!ruta.path("distance").isNumber()||!ruta.path("duration").isNumber()) throw new IllegalStateException();
            double distancia=ruta.path("distance").asDouble(-1),duracion=ruta.path("duration").asDouble(-1);
            if(!Double.isFinite(distancia)||distancia<0||!Double.isFinite(duracion)||duracion<0)
                throw new IllegalStateException();
            if(!"LineString".equals(ruta.path("geometry").path("type").asString())) throw new IllegalStateException();
            var coordenadas=ruta.path("geometry").path("coordinates");
            if(!coordenadas.isArray()||coordenadas.size()<2||coordenadas.size()>10000) throw new IllegalStateException();
            var lista=new ArrayList<Punto>();
            for(var p:coordenadas) {
                if(!p.isArray()||p.size()!=2||!p.path(0).isNumber()||!p.path(1).isNumber()) throw new IllegalStateException();
                double lat=p.path(1).asDouble(),lng=p.path(0).asDouble();
                if(!Double.isFinite(lat)||Math.abs(lat)>90||!Double.isFinite(lng)||Math.abs(lng)>180) throw new IllegalStateException();
                lista.add(new Punto(lat,lng));
            }
            if(distancia(origen,lista.getFirst())>400 || distancia(destino,lista.getLast())>400)
                throw new IllegalStateException();
            return new Ruta(List.copyOf(lista),distancia,duracion);
        } catch(Exception ex) {
            // No propagar ni registrar la URL del proveedor: contiene coordenadas privadas.
            throw new ApiException(HttpStatus.SERVICE_UNAVAILABLE,"RUTA_NO_DISPONIBLE",
                "No pudimos calcular la ruta por calles. El GPS sigue disponible; intenta de nuevo más tarde.");
        } finally { if(conexion!=null) conexion.disconnect(); }
    }
    private static double distancia(Punto a,Punto b) {
        double lat=Math.toRadians(b.latitud()-a.latitud()),lng=Math.toRadians(b.longitud()-a.longitud());
        double h=Math.pow(Math.sin(lat/2),2)+Math.cos(Math.toRadians(a.latitud()))
            *Math.cos(Math.toRadians(b.latitud()))*Math.pow(Math.sin(lng/2),2);
        return 12742000*Math.asin(Math.sqrt(Math.min(1,h)));
    }
}
