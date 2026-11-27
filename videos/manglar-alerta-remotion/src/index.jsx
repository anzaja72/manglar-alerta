import React, {useEffect, useState} from 'react';
import {
  AbsoluteFill, Audio, Composition, Img, OffthreadVideo, Sequence, continueRender,
  delayRender, interpolate, registerRoot, spring, staticFile, useCurrentFrame,
  useVideoConfig,
} from 'remotion';
import {duracion, escenas, fps} from '../editorial.mjs';
import locucion from '../locucion.json';
import './estilo.css';

const frameEn = (segundos) => Math.round(segundos * fps);

const mensajes = {
  inicio: {titulo: 'El manglar\ntambién se cuida\nreportando.', seccion: 'MONITOREO CIUDADANO DEL ATLÁNTICO'},
  qr: {titulo: 'Tu celular.\nUn QR.', seccion: 'REPORTE CIUDADANO', detalle: 'Abre el formulario desde el punto de acceso.'},
  reporte: {titulo: 'Cuéntanos\nqué viste.', seccion: 'REPORTE CIUDADANO', detalle: 'Elige una categoría. El formulario abre directamente.'},
  foto: {titulo: 'Evidencia\nen el lugar.', seccion: 'REPORTE CIUDADANO', detalle: 'Foto opcional, punto GPS y hora de la observación.'},
  pendiente: {titulo: 'El reporte\nqueda guardado.', seccion: 'CONEXIÓN INTERMITENTE', detalle: 'Cuando vuelve la señal, la aplicación reintenta el envío.'},
  seguimiento: {titulo: 'Consulta\nqué pasó.', seccion: 'SEGUIMIENTO', detalle: 'Guarda tu código y vuelve a consultar el estado.'},
  mapa: {titulo: 'Cada alerta,\nen el mapa.', seccion: 'PANEL DE LA CRA'},
  evidencia: {titulo: 'Una alerta\ncon contexto.', seccion: 'PANEL DE LA CRA'},
  decision: {titulo: 'La CRA revisa\ny decide.', seccion: 'VALIDACIÓN TÉCNICA', detalle: 'La decisión queda registrada y puedes consultarla con tu código.'},
};

function Marca() {
  return (
    <div className="marca">
      <Img src={staticFile('logo-cra.png')} />
      <span>Manglar Alerta</span>
    </div>
  );
}

function Imagen({archivo, posicion, ajuste = 'cover', clase = ''}) {
  const esVideo = archivo.endsWith('.mp4');
  const Fuente = esVideo ? OffthreadVideo : Img;
  return (
    <div className={`imagen ${clase}`} style={posicion}>
      <Fuente src={staticFile(archivo)} muted={esVideo || undefined} style={{objectFit: ajuste}} />
    </div>
  );
}

function Pantallas({tipo}) {
  const frame = useCurrentFrame();
  switch (tipo) {
    case 'inicio':
      return (
        <>
          <Img
            className="manglar"
            src={staticFile('manglar.jpg')}
            style={{transform: `scale(${interpolate(frame, [0, 96], [1, 1.065], {extrapolateRight: 'clamp'})})`}}
          />
          <div className="degradado-inicio" />
        </>
      );
    case 'qr':
      return <Imagen archivo="qr.mp4" clase="telefono" posicion={{left: 1160, top: 132, width: 467, height: 785}} />;
    case 'reporte':
      return <Imagen archivo="categoria.jpg" clase="telefono" posicion={{left: 1120, top: 150, width: 524, height: 752}} />;
    case 'foto':
      return (
        <>
          <Imagen archivo="foto.jpg" posicion={{left: 949, top: 289, width: 435, height: 419}} />
          <Imagen archivo="gps.jpg" posicion={{left: 1415, top: 261, width: 407, height: 368}} />
        </>
      );
    case 'pendiente':
      return <Imagen archivo="pendiente.jpg" posicion={{left: 1050, top: 243, width: 723, height: 593}} />;
    case 'seguimiento':
      return <Imagen archivo="recibido.jpg" posicion={{left: 1010, top: 315, width: 793, height: 430}} />;
    case 'mapa':
      return <Imagen archivo="mapa.mp4" posicion={{left: 724, top: 260, width: 1085, height: 558}} />;
    case 'evidencia':
      return (
        <>
          <Imagen archivo="criticidad.jpg" posicion={{left: 1000, top: 227, width: 383, height: 528}} />
          <Imagen archivo="evidencia.jpg" posicion={{left: 1414, top: 240, width: 387, height: 506}} />
        </>
      );
    case 'decision':
      return <Imagen archivo="decision.jpg" posicion={{left: 1075, top: 208, width: 589, height: 659}} />;
    default:
      return null;
  }
}

function Cierre() {
  return (
    <div className="cierre">
      <Img src={staticFile('logo-cra.png')} />
      <h1>Manglar Alerta</h1>
      <p>Monitoreo ciudadano del manglar del Atlántico</p>
      <div className="llamado">manglar-alerta.netlify.app/reportar</div>
    </div>
  );
}

function Escena({tipo}) {
  const frame = useCurrentFrame();
  const {fps} = useVideoConfig();
  const entrada = spring({frame, fps, config: {damping: 20, stiffness: 115, mass: 0.85}});
  const opacidad = interpolate(frame, [0, 7], [0, 1], {extrapolateRight: 'clamp'});
  const esPanel = ['mapa', 'evidencia', 'decision'].includes(tipo);
  const esCierre = tipo === 'cierre';
  const mensaje = mensajes[tipo];

  return (
    <AbsoluteFill className={`escena ${esPanel ? 'escena-panel' : ''}`}>
      <div className="arcos" />
      <AbsoluteFill style={{opacity: tipo === 'inicio' ? 1 : opacidad, transform: `translateY(${(1 - entrada) * 25}px)`}}>
        <Pantallas tipo={tipo} />
        {!esCierre && <Marca />}
        {esCierre ? <Cierre /> : (
          <div className={`mensaje mensaje-${tipo}`}>
            <div className="seccion">{mensaje.seccion}</div>
            <h1>{mensaje.titulo}</h1>
            {mensaje.detalle && <p>{mensaje.detalle}</p>}
            {tipo === 'evidencia' && (
              <div className="metricas">
                <div><strong>68<small>/100</small></strong><span>Criticidad</span></div>
                <div><strong>90<small>/100</small></strong><span>Confianza</span></div>
              </div>
            )}
          </div>
        )}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}

function Video() {
  const frame = useCurrentFrame();
  const [fontHandle] = useState(() => delayRender('Cargando Lato'));
  useEffect(() => {
    document.fonts.load('900 42px Manglar').then(
      () => continueRender(fontHandle),
      () => continueRender(fontHandle),
    );
  }, [fontHandle]);

  const indice = locucion.findIndex(({inicio, final}) => frame >= frameEn(inicio) && frame < frameEn(final));
  return (
    <AbsoluteFill className="video">
      <style>{`@font-face { font-family: Manglar; src: url('${staticFile('lato-black.woff2')}') format('woff2'); font-weight: 900; }`}</style>
      <Audio src={staticFile('audio.m4a')} />
      {escenas.map(({tipo, desde, hasta}) => (
        <Sequence key={tipo} name={tipo} from={frameEn(desde)} durationInFrames={frameEn(hasta) - frameEn(desde)}>
          <Escena tipo={tipo} />
        </Sequence>
      ))}
      {indice >= 0 && <div className="subtitulos"><span>{escenas[indice].texto}</span></div>}
    </AbsoluteFill>
  );
}

function Raiz() {
  return <Composition id="ManglarAlerta" component={Video} durationInFrames={frameEn(duracion)} fps={fps} width={1920} height={1080} />;
}

registerRoot(Raiz);
