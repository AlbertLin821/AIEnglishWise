import React, { useRef } from 'react';
import { ImagePlus, X } from 'lucide-react';

type QuestionImageUploadFieldProps = {
  imageUrl: string;
  imageAlt: string;
  uploading: boolean;
  compact?: boolean;
  getImageSrc: (url: string) => string;
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onAltChange: (value: string) => void;
  onRemove: () => void;
};

export default function QuestionImageUploadField({
  imageUrl,
  imageAlt,
  uploading,
  compact = false,
  getImageSrc,
  onUpload,
  onAltChange,
  onRemove,
}: QuestionImageUploadFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const inputClass = compact ? 'form-input text-sm' : 'form-input';

  return (
    <div className="question-image-upload">
      <div className="question-image-upload__row">
        <input
          ref={inputRef}
          type="file"
          className="question-image-upload__input"
          accept="image/png,image/jpeg,image/webp,image/gif"
          disabled={uploading}
          onChange={onUpload}
          tabIndex={-1}
          aria-hidden="true"
        />
        <button
          type="button"
          className={`btn btn-secondary btn-square${compact ? ' btn-xs' : ' btn-sm'}`}
          disabled={uploading}
          aria-label="上傳圖片"
          title="上傳圖片"
          onClick={() => inputRef.current?.click()}
        >
          <ImagePlus size={compact ? 16 : 18} aria-hidden="true" />
        </button>
        {uploading ? <span className="text-xs text-secondary">圖片上傳中…</span> : null}
      </div>

      <label className="form-hint-label mt-sm">圖片說明（選填）</label>
      <input
        className={inputClass}
        placeholder="可留白"
        value={imageAlt}
        onChange={(e) => onAltChange(e.target.value)}
      />

      {imageUrl ? (
        <div className="question-image-editor mt-sm">
          <img src={getImageSrc(imageUrl)} alt={imageAlt.trim() || '題目圖片'} />
          <button
            type="button"
            className="btn btn-xs btn-secondary"
            aria-label="移除圖片"
            title="移除圖片"
            onClick={onRemove}
          >
            <X size={14} aria-hidden="true" />
          </button>
        </div>
      ) : null}

      <p className="text-xs text-secondary mt-sm">支援 JPG、PNG、WEBP、GIF，單張最多 12MB。</p>
    </div>
  );
}
