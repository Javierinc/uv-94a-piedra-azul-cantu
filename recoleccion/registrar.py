"""Agrega una observación del chat al registro vecinal."""
import argparse
import json
from datetime import date, datetime, timedelta
from pathlib import Path
from tempfile import NamedTemporaryFile
from zoneinfo import ZoneInfo


def actualizar(datos, turno, dia, hecho, resultado=None):
    if datos.get("version") != 1 or not isinstance(datos.get("jornadas"), dict):
        raise ValueError("Formato del registro desconocido.")
    inicio, fecha = date.fromisoformat(turno), date.fromisoformat(dia)
    if inicio.isoformat() != turno or fecha.isoformat() != dia:
        raise ValueError("Usa fechas AAAA-MM-DD.")
    if inicio < date(2026, 12, 1) or inicio.weekday() not in (0, 3):
        raise ValueError("El turno debe ser un lunes o jueves del período de registro.")
    siguiente = inicio + timedelta(days=3 if inicio.weekday() == 0 else 4)
    if not inicio <= fecha <= datetime.now(ZoneInfo("America/Santiago")).date():
        raise ValueError("Revisa la fecha observada y el turno.")
    if hecho == "turno-perdido" and fecha < siguiente:
        raise ValueError("El turno todavía admite un retiro posterior.")
    if hecho in ("sin-paso", "aun-sin-paso", "paso") and fecha >= siguiente:
        raise ValueError("La fecha ya pertenece a otro turno.")
    if resultado and hecho not in ("paso", "limpieza"):
        raise ValueError("La limpieza requiere un retiro confirmado.")

    jornada = datos["jornadas"].get(turno, {})
    estado = jornada.get("estado")
    visita = jornada.get("fechaRetiro")
    anterior = jornada.get("resultado")
    verificado = jornada.get("verificadoEl")
    evento = {"fecha": dia, "hecho": hecho}
    if resultado:
        evento["resultado"] = resultado
    historial = jornada.get("observaciones", [])
    if evento in historial:
        return False
    if hecho in ("sin-paso", "aun-sin-paso"):
        if visita or estado == "no_paso":
            raise ValueError("El turno ya tiene un desenlace. Revisa el reporte antes de cambiarlo.")
        confirmado = hecho == "sin-paso" or estado == "sin_paso_en_turno"
        cambios = {"estado": "sin_paso_en_turno" if confirmado else "pendiente",
                   "verificadoEl": max(dia, verificado or dia)}
    elif hecho == "turno-perdido":
        if visita:
            raise ValueError("Ya hay un retiro registrado para este turno.")
        if estado == "no_paso":
            return False
        cambios = {"estado": "no_paso", "verificadoEl": dia}
    else:
        if hecho == "limpieza" and (not visita or not resultado or dia != visita):
            raise ValueError("La limpieza debe referirse a la fecha de un retiro existente.")
        if estado == "no_paso" or (visita and visita != dia) or (not visita and verificado and verificado > dia):
            raise ValueError("El nuevo reporte contradice una observación anterior.")
        if anterior and resultado and anterior != resultado:
            raise ValueError("Ya existe un resultado de limpieza distinto.")
        if visita == dia and (not resultado or anterior == resultado):
            return False
        cambios = {"estado": "parcial" if estado == "parcial" else "realizado", "fechaRetiro": dia}
        if resultado:
            cambios["resultado"] = resultado
    jornada.update(cambios)
    jornada.setdefault("observaciones", []).append(evento)
    datos["jornadas"][turno] = jornada
    return True


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("turno", help="Lunes o jueves programado, AAAA-MM-DD")
    parser.add_argument("fecha", help="Día observado, AAAA-MM-DD")
    parser.add_argument("hecho", choices=["sin-paso", "aun-sin-paso", "paso", "limpieza", "turno-perdido"])
    parser.add_argument("--resultado", choices=["retiro_total", "quedo_basura"])
    args = parser.parse_args()
    ruta = Path(__file__).resolve().parents[1] / "recoleccion.json"
    datos = json.loads(ruta.read_text(encoding="utf-8"))
    try:
        cambio = actualizar(datos, args.turno, args.fecha, args.hecho, args.resultado)
    except ValueError as error:
        parser.exit(1, f"{error}\n")
    if cambio:
        with NamedTemporaryFile(mode="w", encoding="utf-8", dir=ruta.parent, delete=False) as archivo:
            archivo.write(json.dumps(datos, indent=2, ensure_ascii=False) + "\n")
        Path(archivo.name).replace(ruta)
    print("Jornada actualizada." if cambio else "El reporte ya estaba registrado.")


if __name__ == "__main__":
    main()
