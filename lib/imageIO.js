import Gio from 'gi://Gio';
import GLib from 'gi://GLib';

export function readImage(entry, cancel, asStream = false) {
    if (entry.bytes)
        return asStream ? Gio.MemoryInputStream.new_from_bytes(entry.bytes) : entry.bytes;

    const file = Gio.File.new_for_path(entry.imagePath);
    return new Promise((resolve, reject) => {
        const finish = (source, result) => {
            try {
                resolve(asStream ? source.read_finish(result) : source.load_bytes_finish(result)[0]);
            } catch (error) {
                reject(error);
            }
        };
        if (asStream)
            file.read_async(GLib.PRIORITY_DEFAULT, cancel, finish);
        else
            file.load_bytes_async(cancel, finish);
    });
}
