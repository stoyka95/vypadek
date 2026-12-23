/** Úzká obrazovka: telefon, nebo tablet na výšku. Stejnou hranici mají @media ve styles.css. */
export const narrow = (w: number, h: number) => w < 820 || (w < 1024 && h >= w);
