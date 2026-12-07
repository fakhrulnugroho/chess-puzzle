/**
 * Model Maia-3 23M fp16 dari Hugging Face (bqrio/maia3-onnx). URL dikunci ke satu commit
 * agar berkas yang diunduh tidak berubah diam-diam; URL itu sekaligus menjadi kunci cache.
 */
export const MODEL_COMMIT = '923df9a2e9396b54a09b168bb858ebbd5e5b76bc';

export const MODEL_URL = `https://huggingface.co/bqrio/maia3-onnx/resolve/${MODEL_COMMIT}/maia3-23m.fp16.onnx`;

/** Ukuran berkas model menurut API Hugging Face; dipakai untuk progress dan cek integritas. */
export const MODEL_BYTES = 45_790_054;

/** Nama Cache Storage tempat model disimpan permanen. */
export const MODEL_CACHE_NAME = 'maia-models';
