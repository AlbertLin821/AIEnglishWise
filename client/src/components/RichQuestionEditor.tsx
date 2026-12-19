import { useEffect, useRef } from 'react';
import { useEditor, useEditorState, EditorContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Link from '@tiptap/extension-link';
import TiptapImage from '@tiptap/extension-image';
import {
  Pilcrow,
  Heading2,
  Heading3,
  Bold,
  Italic,
  Underline as UnderlineIcon,
  List,
  ListOrdered,
  Link as LinkIcon,
  Undo2,
  Redo2,
  ImagePlus,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react';
import type { ReactNode } from 'react';
import {
  absolutizeUploadSrc,
  plainTextToQuestionHtml,
  questionHtmlToPlainText,
  relativizeUploadSrc,
  sanitizeQuestionHtml,
} from '../utils/questionRichText';
import { getServerOrigin, questionsApi } from '../api';
import { useTeacherLocale } from '../i18n/TeacherLocaleContext';
import { useToast } from './ToastProvider';
import './QuestionEditor.css';

type RichQuestionEditorValue = {
  text: string;
  html: string;
  json: unknown;
};

type RichQuestionEditorProps = {
  examId?: number;
  content?: string | null;
  onChange: (value: RichQuestionEditorValue) => void;
  placeholder?: string;
};

// Allow a `class` attribute on images so width presets survive save/load
// (the server sanitizer whitelists `class` on all tags). Inline images can sit
// side by side within a line.
const QuestionImage = TiptapImage.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      class: {
        default: null,
        parseHTML: (element) => element.getAttribute('class'),
        renderHTML: (attributes) =>
          attributes.class ? { class: attributes.class as string } : {},
      },
    };
  },
}).configure({ inline: true, allowBase64: false });

const IMAGE_WIDTHS: { title: string; label: string; token: string }[] = [
  { title: 'Full width', label: '1/1', token: 'rich-img--w100' },
  { title: 'Half width', label: '1/2', token: 'rich-img--w50' },
  { title: 'Third width', label: '1/3', token: 'rich-img--w33' },
];

const IMAGE_ALIGNS: { title: string; token: string; Icon: typeof AlignLeft }[] = [
  { title: 'Align left', token: 'rich-img--left', Icon: AlignLeft },
  { title: 'Align center', token: 'rich-img--center', Icon: AlignCenter },
  { title: 'Align right', token: 'rich-img--right', Icon: AlignRight },
];

function ToolbarButton({
  active,
  title,
  onClick,
  children,
}: {
  active?: boolean;
  title: string;
  onClick: () => void;
  children: ReactNode;
}) {
  const { locale } = useTeacherLocale();
  const labels: Record<string, string> = {"Text formatting": "文字格式", "Paragraph": "段落", "Heading 2": "二級標題", "Heading 3": "三級標題", "Bold": "粗體", "Italic": "斜體", "Underline": "底線", "Bullet list": "項目清單", "Ordered list": "編號清單", "Link": "連結", "Insert image": "插入圖片", "Undo": "復原", "Redo": "重做", "Full width": "全寬", "Half width": "半寬", "Third width": "三分之一寬", "Align left": "靠左對齊", "Align center": "置中對齊", "Align right": "靠右對齊"};
  title = locale === "en" ? title : labels[title] ?? title;
  return (
    <button
      type="button"
      className={`rich-editor__btn${active ? ' rich-editor__btn--active' : ''}`}
      onClick={onClick}
      aria-pressed={active ?? undefined}
      aria-label={title}
      title={title}
    >
      {children}
    </button>
  );
}

export default function RichQuestionEditor({
  examId,
  content,
  onChange,
  placeholder,
}: RichQuestionEditorProps) {
  const origin = getServerOrigin();
  const { notify } = useToast();
  const { locale } = useTeacherLocale();
  const label = (text: string) => locale === "en" ? text : ({"Text formatting": "文字格式", "Paragraph": "段落", "Heading 2": "二級標題", "Heading 3": "三級標題", "Bold": "粗體", "Italic": "斜體", "Underline": "底線", "Bullet list": "項目清單", "Ordered list": "編號清單", "Link": "連結", "Insert image": "插入圖片", "Undo": "復原", "Redo": "重做", "Full width": "全寬", "Half width": "半寬", "Third width": "三分之一寬", "Align left": "靠左對齊", "Align center": "置中對齊", "Align right": "靠右對齊"} as Record<string, string>)[text] ?? text;
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        link: false,
        underline: false,
        heading: {
          levels: [1, 2, 3],
        },
      }),
      Underline,
      Link.configure({
        openOnClick: false,
        autolink: true,
        protocols: ['http', 'https', 'mailto'],
      }),
      QuestionImage,
    ],
    content: absolutizeUploadSrc(
      sanitizeQuestionHtml(content) || plainTextToQuestionHtml(content),
      origin,
    ),
    editorProps: {
      attributes: {
        class: 'rich-editor__content',
      },
    },
    onUpdate: ({ editor: nextEditor }) => {
      const html = relativizeUploadSrc(sanitizeQuestionHtml(nextEditor.getHTML()), origin);
      onChange({
        text: questionHtmlToPlainText(html),
        html: html || '',
        json: nextEditor.getJSON(),
      });
    },
  });

  // setContent skips onUpdate for imported drafts but still dispatches a transaction.
  const empty = useEditorState({ editor, selector: ({ editor }) => editor?.isEmpty });

  useEffect(() => {
    if (!editor) return;
    const normalized = sanitizeQuestionHtml(content) || plainTextToQuestionHtml(content);
    const current = relativizeUploadSrc(sanitizeQuestionHtml(editor.getHTML()), origin);
    if (normalized === current) return;
    editor.commands.setContent(absolutizeUploadSrc(normalized || '<p></p>', origin), {
      emitUpdate: false,
    });
  }, [content, editor, origin]);

  const handleInsertImage = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !editor) return;
    if (!file.type.startsWith('image/')) {
      notify('請選擇圖片檔案', 'error');
      return;
    }
    try {
      const res = await questionsApi.uploadImage(file, examId);
      const src = `${origin}${res.data.imageUrl}`;
      const alt = file.name.replace(/\.[^.]+$/, '');
      const escape = (value: string) =>
        value
          .replace(/&/g, '&amp;')
          .replace(/"/g, '&quot;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');
      editor
        .chain()
        .focus()
        .insertContent(
          `<img src="${escape(src)}" alt="${escape(alt)}" class="rich-img rich-img--w100">`,
        )
        .run();
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string | string[] } } }).response?.data
        ?.message;
      notify(Array.isArray(msg) ? msg.join('；') : msg || '圖片上傳失敗', 'error');
    }
  };

  if (!editor) {
    return <div className="form-input rich-editor__loading" role="status">{locale === 'en' ? 'Loading editor…' : '正在載入編輯器…'}</div>;
  }

  const imageSelected = editor.isActive('image');
  const imageClassTokens = String(editor.getAttributes('image').class || '')
    .split(/\s+/)
    .filter(Boolean);

  // Width and alignment are independent tokens in the image's class attribute,
  // so updating one preserves the other.
  const setImageToken = (kind: 'width' | 'align', token: string) => {
    const currentWidth = imageClassTokens.find((t) => t.startsWith('rich-img--w'));
    const currentAlign = IMAGE_ALIGNS.map((a) => a.token).find((t) => imageClassTokens.includes(t));
    const nextWidth = kind === 'width' ? token : currentWidth;
    const nextAlign = kind === 'align' ? token : currentAlign;
    const next = ['rich-img', nextWidth, nextAlign].filter(Boolean).join(' ');
    editor.chain().focus().updateAttributes('image', { class: next }).run();
  };

  return (
    <div className="rich-editor">
      <div className="rich-editor__toolbar" role="toolbar" aria-label={label("Text formatting")}>
        <ToolbarButton title="Paragraph" active={editor.isActive('paragraph')} onClick={() => editor.chain().focus().setParagraph().run()}>
          <Pilcrow size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Heading 2" active={editor.isActive('heading', { level: 2 })} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}>
          <Heading2 size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Heading 3" active={editor.isActive('heading', { level: 3 })} onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}>
          <Heading3 size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
          <Bold size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
          <Italic size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Underline" active={editor.isActive('underline')} onClick={() => editor.chain().focus().toggleUnderline().run()}>
          <UnderlineIcon size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Bullet list" active={editor.isActive('bulletList')} onClick={() => editor.chain().focus().toggleBulletList().run()}>
          <List size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Ordered list" active={editor.isActive('orderedList')} onClick={() => editor.chain().focus().toggleOrderedList().run()}>
          <ListOrdered size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton
          title="Link"
          active={editor.isActive('link')}
          onClick={() => {
            const current = editor.getAttributes('link').href || '';
            const href = window.prompt(locale === 'en' ? 'Enter URL' : '輸入網址', current);
            if (href === null) return;
            if (!href.trim()) {
              editor.chain().focus().unsetLink().run();
              return;
            }
            editor.chain().focus().setLink({ href: href.trim() }).run();
          }}
        >
          <LinkIcon size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Insert image" onClick={() => fileInputRef.current?.click()}>
          <ImagePlus size={16} aria-hidden="true" />
        </ToolbarButton>
        {imageSelected ? (
          <>
            {IMAGE_WIDTHS.map((preset) => (
              <ToolbarButton
                key={preset.token}
                title={preset.title}
                active={imageClassTokens.includes(preset.token)}
                onClick={() => setImageToken('width', preset.token)}
              >
                <span className="rich-editor__btn-text">{preset.label}</span>
              </ToolbarButton>
            ))}
            {IMAGE_ALIGNS.map(({ title, token, Icon }) => (
              <ToolbarButton
                key={token}
                title={title}
                active={imageClassTokens.includes(token)}
                onClick={() => setImageToken('align', token)}
              >
                <Icon size={16} aria-hidden="true" />
              </ToolbarButton>
            ))}
          </>
        ) : null}
        <ToolbarButton title="Undo" onClick={() => editor.chain().focus().undo().run()}>
          <Undo2 size={16} aria-hidden="true" />
        </ToolbarButton>
        <ToolbarButton title="Redo" onClick={() => editor.chain().focus().redo().run()}>
          <Redo2 size={16} aria-hidden="true" />
        </ToolbarButton>
      </div>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="rich-editor__file-input"
        onChange={handleInsertImage}
      />
      <div className="rich-editor__surface">
        <EditorContent editor={editor} />
        {empty && placeholder ? (
          <div className="rich-editor__placeholder" aria-hidden="true">{placeholder}</div>
        ) : null}
      </div>
    </div>
  );
}
