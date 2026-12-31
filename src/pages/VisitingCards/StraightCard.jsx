import { useEffect, useState } from 'react';
import { applyCorners } from '../../utils/cardEdges';
import { applyView, loadImage } from '../../utils/cardStraighten';

// The card itself, cut out of its photo and straightened, so any design looks as it is printed.
// `view` says where the card is in the photo (see utils/cardStraighten.js and cardEdges.js). The saved photo is not changed.
// Without a view (the card was typed in, or saved earlier) the photo is shown as it is.
export default function StraightCard({ image, view, label, size = 1000 }) {
    const [flat, setFlat] = useState(null); // { image, url }
    useEffect(() => {
        if (!view) return undefined;
        let current = true;
        loadImage(image)
            .then((img) => { if (current) setFlat({ image, url: (view.corners ? applyCorners(img, view.corners, size) : applyView(img, view, size)).toDataURL('image/jpeg', 0.92) }); })
            .catch(() => { if (current) setFlat({ image, url: image }); });
        return () => { current = false; };
    }, [image, view, size]);
    const url = view ? (flat?.image === image ? flat.url : '') : image;
    return url ? <img src={url} alt={label} /> : <span className="straight-card-wait" />;
}
