import { useId, useState } from 'react';
import { FileUp } from 'lucide-react';

export function FilePicker({label, accept, multiple = false, disabled, files, onFiles, hint}: {
  label: string; accept: string; multiple?: boolean; disabled: boolean; files: File[];
  onFiles: (files: File[]) => void; hint: string;
}) {
  const id = useId();
  const [dragging, setDragging] = useState(false);
  function choose(list: FileList | null) {
    if (!disabled && list?.length) onFiles(multiple ? Array.from(list) : [list[0]]);
  }
  return <div>
    <input id={id} type="file" aria-label={label} aria-describedby={id + '-hint'} className="peer sr-only"
      multiple={multiple} accept={accept} disabled={disabled}
      onChange={event => { choose(event.currentTarget.files); event.currentTarget.value = ''; }} />
    <label htmlFor={id} data-dragging={dragging}
      className="drop-zone peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-teal-800 peer-disabled:opacity-60 data-[dragging=true]:bg-secondary"
      onDragOver={event => { event.preventDefault(); if (!disabled) setDragging(true); }}
      onDragLeave={() => setDragging(false)}
      onDrop={event => { event.preventDefault(); setDragging(false); choose(event.dataTransfer.files); }}>
      <FileUp className="size-7 text-teal-800" />
      <strong className="max-w-full wrap-anywhere">{files.length ? files.map(f => f.name).join(', ') : label}</strong>
      <span className="text-muted-foreground">{files.length ? 'Choose a replacement' : 'Choose or drop ' + (multiple ? 'files' : 'a file') + ' here'}</span>
      <span id={id + '-hint'} className="text-xs text-muted-foreground">{hint}</span>
    </label>
  </div>;
}
