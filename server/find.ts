import { createDatasetSearch, harbor, huggingFace, kaggle } from '#dataset-search';
import { DATA } from './files.ts';

/** The search for public datasets is a package of its own, in `packages/dataset-search`. Here it gets its folder and its hubs. */
export const search = createDatasetSearch({ folder: DATA, hubs: [huggingFace, harbor, kaggle] });
