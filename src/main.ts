import { DEFAULT_GRID } from './sim/grid';
import { FactoryView } from './render/FactoryView';

const host = document.getElementById('factory');
if (!host) throw new Error('#factory element missing');

await FactoryView.create(host, DEFAULT_GRID);
