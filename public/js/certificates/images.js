const imgsOf = (r) => (r.images ? String(r.images).split('|').filter(Boolean) : []);
const url = (f) => '/uploads/' + f.split('/').map(encodeURIComponent).join('/');
// upload with progress (XHR), files from a picker or a drop
function uploadFiles(resource, row, files, onProgress) {
  return new Promise((resolve, reject) => {
    const fd = new FormData();
    [...files].forEach((f) => fd.append('files', f));
    const x = new XMLHttpRequest();
    x.open('POST', `/api/cert-images/${resource}/${row.id}`);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress && onProgress(e.loaded / e.total);
    x.onload = () => {
      let d;
      try {
        d = JSON.parse(x.responseText);
      } catch {
        d = {};
      }
      if (x.status >= 200 && x.status < 300) resolve(d);
      else reject(new Error(d.error || x.statusText));
    };
    x.onerror = () => reject(new Error('Upload failed'));
    x.send(fd);
  });
}
const accepted = (files) => [...files].filter((f) => /^image\//.test(f.type) || f.type === 'application/pdf');

export { imgsOf, url, uploadFiles, accepted };
