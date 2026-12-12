import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import {HistoryStore, IMAGES_DIR} from '../lib/historyStore.js';
import {readImage} from '../lib/imageIO.js';

function assert(condition, message) {
    if (!condition)
        throw Error(message);
}

assert(GLib.getenv('CLIPBOARD_TEST_DIR') === GLib.get_user_data_dir() &&
    !Gio.File.new_for_path(IMAGES_DIR).query_exists(null), 'Run via tests/run.sh');

const store = new HistoryStore({persistUnpinned: false, maxTextEntries: 2});
const first = store.addText('one');
store.togglePin(first.id);
store.addText('two');
store.addText('three');
store.togglePin(first.id);
assert(store.length === 2 && !store.getById(first.id), 'unpin enforces limits');

const data = GLib.Bytes.new([255, 216, 255, 224]);
const entry = store.addImage(data, 'test', 'image/jpeg');
const cancel = new Gio.Cancellable();
store.flush();
assert(!entry.imagePath && (await readImage(entry, cancel)).equal(data), 'RAM image');
assert(new HistoryStore().length === 0, 'no private history on disk');
assert(!Gio.File.new_for_path(IMAGES_DIR).enumerate_children('standard::name',
    Gio.FileQueryInfoFlags.NONE, null).next_file(null), 'no private files');
store.togglePin(entry.id);
async function waitForImage(image) {
    for (let i = 0; i < 100 && !image.imagePath; i++) {
        await new Promise(resolve => GLib.timeout_add(GLib.PRIORITY_DEFAULT, 10, () => {
            resolve();
            return GLib.SOURCE_REMOVE;
        }));
    }
}
await waitForImage(entry);
assert(entry.imagePath?.endsWith('.jpeg'), 'async cache write');
store.flush();
const path = Gio.File.new_for_path(entry.imagePath);
const restored = new HistoryStore({persistUnpinned: false});
const copy = restored.getById(entry.id);
assert(copy.mime === 'image/jpeg' && (await readImage(copy, cancel)).equal(data), 'disk image');
const stream = await readImage(copy, cancel, true);
assert(stream.read_bytes(4, null).equal(data), 'thumbnail stream');
stream.close(null);
delete copy.mime; // Simulate an older cache record.
restored.togglePin(copy.id);
assert(copy.mime === 'image/jpeg', 'legacy format detection');
assert(!path.query_exists(null) && copy.bytes.equal(data), 'unpin removes cache');
restored.setPersistUnpinned(true);
await waitForImage(copy);
assert(copy.imagePath && !copy.bytes, 'persistence on');
restored.setPersistUnpinned(false);
assert(!copy.imagePath && copy.bytes.equal(data), 'persistence off');
restored.clearAll();
restored.destroy();
assert(new HistoryStore().length === 0, 'cleared');
print('History and image I/O passed');
