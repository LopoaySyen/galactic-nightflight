'use client';

import { useEffect, useRef, useState } from 'react';
import { FlightIcon } from './flight-icon';
import { useObservationLanguage } from './observation-language';

export function SkySnapshot({ capture, disabled, onPreview }: {
  capture: (canvas: HTMLCanvasElement) => boolean;
  disabled: boolean;
  onPreview: (open: boolean) => void;
}) {
  const { language } = useObservationLanguage();
  const en = language === 'en';
  const dialog = useRef<HTMLDialogElement>(null);
  const previewCanvas = useRef<HTMLCanvasElement>(null);
  const [photo, setPhoto] = useState<{ url: string; filename: string } | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => () => {
    if (photo) URL.revokeObjectURL(photo.url);
  }, [photo]);
  const take = () => {
    const preview = dialog.current;
    if (!preview) return;
    onPreview(true);
    setFailed(false);
    preview.showModal();
    try {
      const canvas = previewCanvas.current;
      if (!canvas || !capture(canvas)) { setFailed(true); return; }
      canvas.toBlob(blob => {
        if (preview.open) {
          setFailed(!blob);
          if (blob) setPhoto({ url: URL.createObjectURL(blob), filename: `Nightflight-${Date.now()}.png` });
        }
      }, 'image/png');
    } catch { setFailed(true); }
  };
  return <>
    <button className="snapshot-button" aria-label={en ? 'Take a sky photo' : '星空留影'} title={en ? 'Take a sky photo' : '星空留影'} disabled={disabled} type="button" onClick={take}><FlightIcon name="camera" size={19}/></button>
    <dialog className="snapshot-dialog" ref={dialog} aria-label={en ? 'Sky photo' : '星空留影'}
      onKeyDown={event => event.stopPropagation()}
      onClose={() => {
        if (previewCanvas.current) previewCanvas.current.width = 1;
        setPhoto(null);
        onPreview(false);
      }}>
      <header><h2>{en ? 'Sky photo' : '星空留影'}</h2><button type="button" onClick={() => dialog.current?.close()} aria-label={en ? 'Close preview' : '关闭预览'}><FlightIcon name="close"/></button></header>
      <canvas hidden={!photo} ref={previewCanvas} role="img" aria-label={en ? 'A snapshot of your current view' : '当前星空留影预览'}/>
      {!photo &&
        <p role="status">{failed ? (en ? 'Capture failed. Close and retry.' : '留影失败，请关闭后再试。') : (en ? 'Capturing…' : '正在留影…')}</p>}
      {photo && <a href={photo.url} download={photo.filename}>{en ? 'Save PNG' : '保存为 PNG'} <FlightIcon name="down"/></a>}
    </dialog>
  </>;
}
