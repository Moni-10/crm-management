import { useEffect, useRef, useState } from 'react';
import { Camera } from 'lucide-react';
import { Modal } from '../../components/ui';

// Live camera picture with a button to take the photo. onPhoto(Blob).
export default function CameraModal({ onPhoto, onClose }) {
    const video = useRef(null);
    const [ready, setReady] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => {
        let stream;
        let closed = false;
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } } })
            .then((opened) => {
                stream = opened;
                if (closed) stream.getTracks().forEach((t) => t.stop());
                else video.current.srcObject = stream;
            })
            .catch((err) => {
                if (closed) return;
                setError(err.name === 'NotAllowedError' ? 'The camera is blocked. Allow it in the browser and try again.'
                    : err.name === 'NotFoundError' ? 'No camera was found on this device. Use Upload Picture instead.'
                        : 'The camera could not be opened. Is another program using it?');
            });
        return () => { closed = true; stream?.getTracks().forEach((t) => t.stop()); };
    }, []);

    const take = () => {
        const canvas = document.createElement('canvas');
        canvas.width = video.current.videoWidth;
        canvas.height = video.current.videoHeight;
        canvas.getContext('2d').drawImage(video.current, 0, 0);
        canvas.toBlob((blob) => { if (blob) onPhoto(blob); onClose(); }, 'image/jpeg', 0.95);
    };

    return (
        <Modal
            title="Click photo"
            onClose={onClose}
            footer={<><button type="button" className="btn" onClick={onClose}>Cancel</button><button type="button" className="btn btn-primary" onClick={take} disabled={!ready}><Camera /> Take photo</button></>}
        >
            {error
                ? <p className="card-editor-error" role="alert">{error}</p>
                : <video ref={video} autoPlay playsInline muted onLoadedMetadata={() => setReady(true)} style={{ width: '100%', borderRadius: 12, background: '#000' }} />}
        </Modal>
    );
}
