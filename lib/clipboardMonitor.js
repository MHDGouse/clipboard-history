import GLib from 'gi://GLib';
import Meta from 'gi://Meta';
import St from 'gi://St';

const IMAGE_MIMES = ['image/png', 'image/bmp', 'image/jpeg', 'image/tiff'];

export class ClipboardMonitor {
    constructor({intervalMs, onNewText, onNewImage, shouldCapture, captureImages}) {
        this._intervalMs = intervalMs;
        this._onNewText = onNewText;
        this._onNewImage = onNewImage;
        this._shouldCapture = shouldCapture;
        this._captureImages = captureImages;
        this._clipboard = St.Clipboard.get_default();
        this._selection = global.display.get_selection();
        this._pending = null;
    }

    start() {
        if (this._signal)
            return;

        // Decide at ownership change, before focus or incognito can change.
        this._signal = this._selection.connect('owner-changed', (_, type, owner) => {
            if (type !== Meta.SelectionType.SELECTION_CLIPBOARD)
                return;
            this.invalidate();
            if (!owner || !this._shouldCapture())
                return;
            this._pending = {
                source: global.display.get_focus_window()?.get_wm_class() ?? '',
                images: this._captureImages,
            };
            this._schedule();
        });
    }

    invalidate() {
        this._pending = null;
        if (this._timer) {
            GLib.Source.remove(this._timer);
            this._timer = 0;
        }
    }

    destroy() {
        this.invalidate();
        if (this._signal)
            this._selection.disconnect(this._signal);
        this._signal = 0;
    }

    setInterval(ms) {
        this._intervalMs = ms;
    }

    setCaptureImages(enabled) {
        this._captureImages = enabled;
        if (!enabled && this._pending)
            this._pending.images = false;
    }

    _schedule() {
        const copy = this._pending;
        this._timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, this._intervalMs, () => {
            this._timer = 0;
            if (this._valid(copy)) {
                this._clipboard.get_text(St.ClipboardType.CLIPBOARD, (_, text) => {
                    if (!this._valid(copy))
                        return;
                    if (text)
                        this._onNewText(text, copy.source);
                    else
                        this._readImage(copy, 0);
                });
            }
            return GLib.SOURCE_REMOVE;
        });
    }

    _valid(copy) {
        return this._pending === copy && this._shouldCapture();
    }

    _readImage(copy, index) {
        if (!this._valid(copy) || !copy.images || index >= IMAGE_MIMES.length)
            return;
        const mime = IMAGE_MIMES[index];
        this._clipboard.get_content(St.ClipboardType.CLIPBOARD, mime, (_, bytes) => {
            if (!this._valid(copy) || !copy.images)
                return;
            if (bytes?.get_size())
                this._onNewImage(bytes, copy.source, mime);
            else
                this._readImage(copy, index + 1);
        });
    }
}
