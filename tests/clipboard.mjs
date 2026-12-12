import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

// Run the Shell-facing modules against controlled GI and selection callbacks.
let ownerChanged, timeout, reply, imageReply, allowed = false;
const captured = [];
const clipboard = {
    get_text: (_, callback) => reply = callback,
    get_content: (_, mime, callback) => imageReply = callback,
    set_content: (_, mime) => captured.push(mime),
};
const selection = {
    connect: (_, callback) => { ownerChanged = callback; return 1; },
    disconnect: () => {},
};
const context = vm.createContext({
    GLib: {
        timeout_add: (_, ms, callback) => { timeout = callback; return 1; },
        Source: {remove: () => timeout = null},
    },
    St: {Clipboard: {get_default: () => clipboard}, ClipboardType: {CLIPBOARD: 1}},
    Meta: {SelectionType: {SELECTION_CLIPBOARD: 1}},
    global: {display: {get_selection: () => selection, get_focus_window: () => null}},
    readImage: entry => {
        if (!entry.bytes)
            throw Error('Missing file');
        return entry.bytes;
    },
    console: {error() {}},
});
function load(file, name) {
    const code = readFileSync('lib/' + file, 'utf8')
        .replace(/^import .*$/gm, '').replace(/^export /gm, '');
    return vm.runInContext(code + '\n' + name, context);
}
const Monitor = load('clipboardMonitor.js', 'ClipboardMonitor');
const monitor = new Monitor({
    shouldCapture: () => allowed,
    onNewText: text => captured.push(text),
    onNewImage: () => captured.push('image'),
    captureImages: true,
});
monitor.start();
const copy = () => ownerChanged(null, 1, {});
copy();
allowed = true;
assert.equal(timeout, undefined);
copy();
timeout();
monitor.invalidate();
reply(null, 'private');
copy();
timeout();
reply(null, null);
allowed = false;
imageReply(null, {get_size: () => 4});
allowed = true;
copy();
timeout();
reply(null, 'public');
assert.deepEqual(captured, ['public']);
monitor.destroy();

const restore = load('pasteService.js', 'setClipboardFromEntry');
const cancel = {is_cancelled: () => false};
assert.equal(await restore({type: 'image', imagePath: 'missing'}, cancel), false);
assert.equal(await restore({type: 'image', bytes: {get_size: () => 4}, mime: 'image/jpeg'}, cancel), true);
assert.deepEqual(captured, ['public', 'image/jpeg']);
console.log('Clipboard privacy and restore passed');
