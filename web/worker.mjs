import {search} from './engine.mjs';
self.onmessage=({data})=>self.postMessage(search(data.board,data.side,data.level,data.previous));
