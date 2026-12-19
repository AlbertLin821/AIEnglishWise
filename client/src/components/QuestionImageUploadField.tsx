import React, { useId, useRef } from 'react';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { ImagePlus } from 'lucide-react';
import './QuestionEditor.css';

type QuestionImageUploadFieldProps = {
  imageUrl: string;
  imageAlt: string;
  uploading: boolean;
  getImageSrc: (url: string) => string;
  onUpload: (event: React.ChangeEvent<HTMLInputElement>) => void;
  onAltChange: (value: string) => void;
  onRemove: () => void;
};

export default function QuestionImageUploadField({
  imageUrl,
  imageAlt,
  uploading,
  getImageSrc,
  onUpload,
  onAltChange,
  onRemove,
}: QuestionImageUploadFieldProps) {
  const { locale } = useTeacherLocale();
  const en = locale === 'en';
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();

  return (
    <div className="question-image-upload">
      {imageUrl ? (
        <div className="question-image-editor">
          <img src={getImageSrc(imageUrl)} alt={imageAlt.trim() || (en ? 'Question image' : '題目圖片')} />
        </div>
      ) : null}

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
        <button type="button" className="staff-btn" disabled={uploading} onClick={() => inputRef.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" />
          {imageUrl ? (en ? 'Replace image' : '更換圖片') : en ? 'Upload image' : '上傳圖片'}
        </button>
        {imageUrl ? (
          <button type="button" className="staff-btn staff-btn--quiet" disabled={uploading} onClick={onRemove}>
            {en ? 'Remove image' : '移除圖片'}
          </button>
        ) : null}
        {uploading ? (
          <span className="question-image-upload__status" role="status">
            {en ? 'Uploading image…' : '圖片上傳中…'}
          </span>
        ) : null}
      </div>
      <p className="staff-field__help">
        {en ? 'JPG, PNG, WebP or GIF, up to 12 MB per image.' : '支援 JPG、PNG、WEBP、GIF，單張最多 12MB。'}
      </p>

      <div className="staff-field question-image-upload__alt">
        <label className="staff-field__label" htmlFor={`${id}-alt`}>
          {en ? 'Image description (optional)' : '圖片說明（選填）'}
        </label>
        <input
          id={`${id}-alt`}
          className="staff-input"
          placeholder={en ? 'Optional description' : '可留白'}
          value={imageAlt}
          onChange={(e) => onAltChange(e.target.value)}
        />
      </div>
    </div>
  );
}
