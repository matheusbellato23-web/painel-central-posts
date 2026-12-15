'use client'

import { useState, useEffect, useRef } from 'react'
import { useEditor, EditorContent } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import Underline from '@tiptap/extension-underline'
import Link from '@tiptap/extension-link'
import TextAlign from '@tiptap/extension-text-align'
import TextStyle from '@tiptap/extension-text-style'
import Color from '@tiptap/extension-color'
import Highlight from '@tiptap/extension-highlight'
import FontFamily from '@tiptap/extension-font-family'
import { Extension, Node, mergeAttributes } from '@tiptap/core'
import { formatArticleHtml } from '@/lib/formatArticleHtml'
import { apiUrl } from '@/lib/base-path'
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  List,
  ListOrdered,
  Quote,
  Link2,
  Unlink,
  Image as ImageIcon,
  Video as VideoIcon,
  Undo2,
  Redo2,
  Highlighter,
  Type,
  Minus,
  RemoveFormatting,
  Upload,
  Loader2,
  Code,
  X,
  Trash2,
  FileText,
} from 'lucide-react'

type ImageAlign = 'left' | 'right' | 'center' | 'full'

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    editorialImage: {
      setImage: (options: {
        src: string
        alt?: string
        caption?: string | null
        align?: ImageAlign
        width?: string | null
      }) => ReturnType
    }
  }
}

const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() {
    return { types: ['textStyle'] }
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => {
              if (element.tagName === 'SMALL') return '10px'
              return element.style.fontSize?.replace(/['"]+/g, '') || null
            },
            renderHTML: (attributes) => {
              if (!attributes.fontSize) return {}
              return { style: `font-size: ${attributes.fontSize}` }
            },
          },
        },
      },
    ]
  },
  addCommands() {
    return {
      setFontSize:
        (fontSize: string) =>
        ({ chain }: any) =>
          chain().setMark('textStyle', { fontSize }).run(),
      unsetFontSize:
        () =>
        ({ chain }: any) =>
          chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run(),
    } as any
  },
})

function detectAlignFromElement(el: HTMLElement): ImageAlign {
  const explicit = el.getAttribute('data-align')
  if (explicit === 'left' || explicit === 'right' || explicit === 'center' || explicit === 'full') {
    return explicit
  }
  const cls = el.className || ''
  if (cls.includes('alignleft') || el.style?.float === 'left') return 'left'
  if (cls.includes('alignright') || el.style?.float === 'right') return 'right'
  if (cls.includes('aligncenter')) return 'center'
  return 'full'
}

function normalizeWidthAttr(rawWidth: string | null | undefined, align: ImageAlign): string | null {
  if (align === 'full') return null
  if (!rawWidth) return align === 'left' || align === 'right' ? '45%' : null
  const trimmed = rawWidth.trim()
  if (!trimmed) return null
  if (/^\d+$/.test(trimmed)) return `${trimmed}px`
  return trimmed
}

const WP_ALIGN_CLASS: Record<ImageAlign, string> = {
  left: 'alignleft',
  right: 'alignright',
  center: 'aligncenter',
  full: 'alignfull',
}

const EditorialImageNode = Node.create({
  name: 'image',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      src: { default: null },
      alt: { default: null },
      caption: { default: null },
      align: { default: 'full' },
      width: { default: null },
    }
  },
  parseHTML() {
    return [
      {
        tag: 'figure',
        getAttrs: (node) => {
          const el = node as HTMLElement
          const img = el.querySelector('img')
          if (!img) return false
          const src = img.getAttribute('src')
          if (!src) return false
          const align =
            detectAlignFromElement(el) !== 'full'
              ? detectAlignFromElement(el)
              : detectAlignFromElement(img)
          const rawW = el.style?.width || img.style?.width || img.getAttribute('width')
          const caption = el.querySelector('figcaption')?.textContent?.trim() || null
          return {
            src,
            alt: img.getAttribute('alt') || caption || null,
            caption,
            align,
            width: normalizeWidthAttr(rawW, align),
          }
        },
      },
      {
        tag: 'img[src]',
        getAttrs: (node) => {
          const el = node as HTMLElement
          const src = el.getAttribute('src')
          if (!src) return false
          const align = detectAlignFromElement(el)
          const rawW = el.style?.width || el.getAttribute('width')
          return {
            src,
            alt: el.getAttribute('alt') || null,
            caption: null,
            align,
            width: normalizeWidthAttr(rawW, align),
          }
        },
      },
    ]
  },
  renderHTML({ HTMLAttributes }) {
    const align: ImageAlign = HTMLAttributes.align || 'full'
    const width: string | null = HTMLAttributes.width || null
    const caption: string | null = HTMLAttributes.caption || null
    const style = width && align !== 'full' ? `width: ${width};` : undefined
    const wpClass = WP_ALIGN_CLASS[align] || 'alignfull'

    return [
      'figure',
      {
        class: `wp-caption article-figure ${wpClass}`,
        'data-align': align,
        ...(style ? { style } : {}),
      },
      [
        'img',
        {
          src: HTMLAttributes.src,
          alt: HTMLAttributes.alt || caption || 'Foto da matéria',
        },
      ],
      ...(caption ? [['figcaption', { class: 'wp-caption-text' }, caption]] : []),
    ]
  },
  addCommands() {
    return {
      setImage:
        (options: {
          src: string
          alt?: string
          caption?: string | null
          align?: ImageAlign
          width?: string | null
        }) =>
        ({ commands }: any) => {
          return commands.insertContent({
            type: this.name,
            attrs: {
              src: options.src,
              alt: options.alt || null,
              caption: options.caption || null,
              align: options.align || 'full',
              width: options.width || null,
            },
          })
        },
    } as any
  },
})

const VideoNode = Node.create({
  name: 'video',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { src: { default: null } }
  },
  parseHTML() {
    return [{ tag: 'video[src]' }]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'video',
      mergeAttributes(HTMLAttributes, {
        controls: 'true',
        playsinline: 'true',
        preload: 'metadata',
        class: 'w-full rounded my-4 bg-black max-h-[520px]',
      }),
    ]
  },
})

const VideoEmbedNode = Node.create({
  name: 'videoEmbed',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return { src: { default: null } }
  },
  parseHTML() {
    return [
      {
        tag: 'div[data-video-embed]',
        getAttrs: (el) => {
          const iframe = (el as HTMLElement).querySelector('iframe')
          return iframe ? { src: iframe.getAttribute('src') } : false
        },
      },
      { tag: 'iframe[src]' },
    ]
  },
  renderHTML({ HTMLAttributes }) {
    return [
      'div',
      {
        'data-video-embed': '',
        class: 'my-5 aspect-video w-full overflow-hidden rounded bg-black',
      },
      [
        'iframe',
        mergeAttributes(HTMLAttributes, {
          class: 'w-full h-full border-0',
          allowfullscreen: 'true',
          loading: 'lazy',
        }),
      ],
    ]
  },
})

function resolveVideoInput(rawUrl: string): { kind: 'video' | 'embed'; src: string } {
  const url = rawUrl.trim()
  const ytMatch = url.match(
    /(?:youtube\.com\/(?:watch\?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([a-zA-Z0-9_-]{6,})/i
  )
  if (ytMatch) return { kind: 'embed', src: `https://www.youtube.com/embed/${ytMatch[1]}` }

  const vimeoMatch = url.match(/vimeo\.com\/(?:video\/)?(\d+)/i)
  if (vimeoMatch) return { kind: 'embed', src: `https://player.vimeo.com/video/${vimeoMatch[1]}` }

  const igMatch = url.match(/instagram\.com\/(p|reel|tv)\/([a-zA-Z0-9_-]+)/i)
  if (igMatch) {
    return { kind: 'embed', src: `https://www.instagram.com/${igMatch[1]}/${igMatch[2]}/embed` }
  }

  return { kind: 'video', src: url }
}

async function uploadMediaToServer(file: File): Promise<string | null> {
  try {
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch(apiUrl('/api/upload'), { method: 'POST', body: fd })
    const data = await res.json()
    return res.ok && data.url ? data.url : null
  } catch {
    return null
  }
}

function dataUrlToFile(dataUrl: string, index: number): File | null {
  const match = dataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/)
  if (!match) return null
  const mime = match[1]
  const binStr = atob(match[2])
  const bytes = new Uint8Array(binStr.length)
  for (let i = 0; i < binStr.length; i++) bytes[i] = binStr.charCodeAt(i)
  const ext = mime.split('/')[1]?.replace(/[^a-z0-9]/gi, '') || 'png'
  return new File([bytes], `pasted-${Date.now()}-${index}.${ext}`, { type: mime })
}

async function processPastedHtmlImages(html: string, fallbackFiles: File[]): Promise<string> {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const imgs = Array.from(doc.querySelectorAll('img'))
  let fileIdx = 0

  for (let i = 0; i < imgs.length; i++) {
    const img = imgs[i]
    const src = img.getAttribute('src') || ''
    if (src.startsWith('data:image/')) {
      const file = dataUrlToFile(src, i)
      if (file) {
        const uploadedUrl = await uploadMediaToServer(file)
        if (uploadedUrl) img.setAttribute('src', uploadedUrl)
      }
    } else if (
      (!src || src.startsWith('file://') || src.startsWith('blob:')) &&
      fileIdx < fallbackFiles.length
    ) {
      const uploadedUrl = await uploadMediaToServer(fallbackFiles[fileIdx++])
      if (uploadedUrl) img.setAttribute('src', uploadedUrl)
    }
  }
  return doc.body.innerHTML
}

interface RichTextEditorProps {
  value: string
  onChange: (html: string) => void
  initialCodeMode?: boolean
}

const FONT_FAMILIES = [
  { label: 'Jornal (Serifada)', value: 'Georgia, serif' },
  { label: 'Moderna (Sem serifa)', value: 'Arial, Helvetica, sans-serif' },
  { label: 'Destaque (Impact)', value: 'Impact, sans-serif' },
]

const FONT_SIZES = [
  { label: '10 px (Crédito)', value: '10px' },
  { label: '12 px (Legenda)', value: '12px' },
  { label: '14 px (Pequeno)', value: '14px' },
  { label: '16 px (Normal)', value: '16px' },
  { label: '18 px (Jornal)', value: '18px' },
  { label: '20 px (Médio)', value: '20px' },
  { label: '24 px (Grande)', value: '24px' },
]

const TEXT_COLORS = ['#0f172a', '#0038a8', '#c8102e', '#64748b', '#15803d', '#b45309', '#ffffff']
const BG_COLORS = ['#fef08a', '#dbeafe', '#fee2e2', '#dcfce7', '#f1f5f9', '#0f172a']

const IMAGE_WIDTH_PRESETS = [
  { label: 'Mini (190px)', value: '190px' },
  { label: 'Pequena (35%)', value: '35%' },
  { label: 'Média (48%)', value: '48%' },
  { label: 'Grande (68%)', value: '68%' },
  { label: 'Inteira (100%)', value: '100%' },
]

export default function RichTextEditor({
  value,
  onChange,
  initialCodeMode = false,
}: RichTextEditorProps) {
  const [showLinkBox, setShowLinkBox] = useState(false)
  const [linkUrl, setLinkUrl] = useState('')
  const [showImageBox, setShowImageBox] = useState(false)
  const [imageUrlInput, setImageUrlInput] = useState('')
  const [imageAltInput, setImageAltInput] = useState('')
  const [imageAlignInput, setImageAlignInput] = useState<ImageAlign>('full')
  const [imageWidthInput, setImageWidthInput] = useState<string>('100%')
  const [uploadingImage, setUploadingImage] = useState(false)
  const [pastingMedia, setPastingMedia] = useState(false)
  const [uploadError, setUploadError] = useState('')
  const [showVideoBox, setShowVideoBox] = useState(false)
  const [videoUrlInput, setVideoUrlInput] = useState('')
  const [showColorMenu, setShowColorMenu] = useState<'text' | 'bg' | null>(null)
  const [showHtmlSource, setShowHtmlSource] = useState(initialCodeMode)
  const lastExternalValueRef = useRef<string>(value)
  const editorRef = useRef<ReturnType<typeof useEditor>>(null)

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3, 4] } }),
      Underline,
      TextStyle,
      Color,
      FontFamily,
      FontSize,
      Highlight.configure({ multicolor: true }),
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          rel: 'noopener noreferrer',
          target: '_blank',
          class: 'text-primary underline hover:opacity-80',
        },
      }),
      EditorialImageNode,
      VideoNode,
      VideoEmbedNode,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
        defaultAlignment: 'justify',
      }),
    ],
    content: formatArticleHtml(value || ''),
    editorProps: {
      attributes: {
        class:
          'article-prose min-h-[340px] sm:min-h-[440px] max-h-[62vh] overflow-y-auto p-4 sm:p-5 focus:outline-none',
      },
      handlePaste: (_view, event) => {
        const clipboard = event.clipboardData
        if (!clipboard) return false

        const imageFiles: File[] = []
        if (clipboard.files && clipboard.files.length > 0) {
          for (const f of Array.from(clipboard.files)) {
            if (f.type.startsWith('image/')) imageFiles.push(f)
          }
        } else if (clipboard.items) {
          for (const item of Array.from(clipboard.items)) {
            if (item.kind === 'file' && item.type.startsWith('image/')) {
              const f = item.getAsFile()
              if (f) imageFiles.push(f)
            }
          }
        }

        const textHtml = clipboard.getData('text/html') || ''
        const textPlain = (clipboard.getData('text/plain') || '').trim()

        if (imageFiles.length > 0 && !textPlain) {
          event.preventDefault()
          setPastingMedia(true)
          ;(async () => {
            try {
              for (const file of imageFiles) {
                const url = await uploadMediaToServer(file)
                if (url) {
                  editorRef.current?.chain().focus().setImage({ src: url, alt: 'Foto da matéria' }).run()
                } else {
                  setUploadError('Falha ao enviar imagem colada (JPG, PNG, WebP ou GIF até 12 MB).')
                }
              }
            } finally {
              setPastingMedia(false)
            }
          })()
          return true
        }

        if (textHtml && /<img[^>]+src=["'](?:data:image\/|file:\/\/|blob:)/i.test(textHtml)) {
          event.preventDefault()
          setPastingMedia(true)
          ;(async () => {
            try {
              const cleanedHtml = await processPastedHtmlImages(textHtml, imageFiles)
              editorRef.current?.chain().focus().insertContent(cleanedHtml).run()
            } finally {
              setPastingMedia(false)
            }
          })()
          return true
        }

        if (!textHtml && /^https?:\/\/\S+\.(?:jpg|jpeg|png|webp|gif)(?:\?\S*)?$/i.test(textPlain)) {
          event.preventDefault()
          editorRef.current?.chain().focus().setImage({ src: textPlain, alt: 'Foto da matéria' }).run()
          return true
        }

        return false
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !event.dataTransfer?.files?.length) return false
        const imageFiles = Array.from(event.dataTransfer.files).filter((f) =>
          f.type.startsWith('image/')
        )
        if (imageFiles.length === 0) return false

        event.preventDefault()
        const coords = view.posAtCoords({ left: event.clientX, top: event.clientY })
        setPastingMedia(true)
        ;(async () => {
          try {
            for (const file of imageFiles) {
              const url = await uploadMediaToServer(file)
              if (url) {
                const chain = editorRef.current?.chain().focus()
                if (coords) chain?.setTextSelection(coords.pos)
                chain?.setImage({ src: url, alt: 'Foto da matéria' }).run()
              } else {
                setUploadError('Falha ao enviar imagem arrastada.')
              }
            }
          } finally {
            setPastingMedia(false)
          }
        })()
        return true
      },
    },
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML()
      lastExternalValueRef.current = html
      onChange(html)
    },
  })

  editorRef.current = editor

  useEffect(() => {
    if (!editor || showHtmlSource) return
    if (value !== lastExternalValueRef.current) {
      lastExternalValueRef.current = value
      editor.commands.setContent(formatArticleHtml(value || ''), false)
    }
  }, [value, editor, showHtmlSource])

  if (!editor) {
    return (
      <div className="rounded-lg border border-border bg-slate-50 p-8 text-center text-xs text-slate-500">
        Carregando editor visual...
      </div>
    )
  }

  const currentHeadingValue = editor.isActive('heading', { level: 2 })
    ? 'h2'
    : editor.isActive('heading', { level: 3 })
    ? 'h3'
    : editor.isActive('heading', { level: 4 })
    ? 'h4'
    : 'p'

  const currentFontFamily = editor.getAttributes('textStyle').fontFamily || ''
  const currentFontSize = editor.getAttributes('textStyle').fontSize || ''
  const currentTextColor = editor.getAttributes('textStyle').color || '#0f172a'
  const currentBgColor = editor.getAttributes('highlight').color || '#fef08a'

  const isImageSelected = editor.isActive('image')
  const selectedImgAttrs = isImageSelected ? editor.getAttributes('image') : null

  const updateSelectedImage = (
    attrs: Partial<{ align: ImageAlign; width: string | null; caption: string | null }>
  ) => {
    editor.chain().focus().updateAttributes('image', attrs).run()
  }

  const handleHeadingChange = (val: string) => {
    const chain = editor.chain().focus()
    if (val === 'p') chain.setParagraph().run()
    else if (val === 'h2') chain.toggleHeading({ level: 2 }).run()
    else if (val === 'h3') chain.toggleHeading({ level: 3 }).run()
    else if (val === 'h4') chain.toggleHeading({ level: 4 }).run()
  }

  const closeAllPanels = () => {
    setShowLinkBox(false)
    setShowImageBox(false)
    setShowVideoBox(false)
    setShowColorMenu(null)
  }

  const handleToggleHtmlMode = () => {
    if (showHtmlSource) {
      lastExternalValueRef.current = value
      editor.commands.setContent(formatArticleHtml(value || ''), false)
    }
    closeAllPanels()
    setShowHtmlSource((s) => !s)
  }

  const handleOpenLinkBox = () => {
    setLinkUrl(editor.getAttributes('link').href || '')
    const next = !showLinkBox
    closeAllPanels()
    setShowLinkBox(next)
  }

  const handleApplyLink = (e: React.FormEvent) => {
    e.preventDefault()
    const trimmed = linkUrl.trim()
    if (!trimmed) {
      editor.chain().focus().unsetLink().run()
      setShowLinkBox(false)
      return
    }
    const normalizedUrl = /^(https?:\/\/|mailto:|tel:|\/)/i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`
    editor.chain().focus().extendMarkRange('link').setLink({ href: normalizedUrl }).run()
    setShowLinkBox(false)
    setLinkUrl('')
  }

  const insertConfiguredImage = (url: string) => {
    const caption = imageAltInput.trim() || null
    const align = imageAlignInput
    const width =
      align === 'full' ? null : imageWidthInput === '100%' ? '48%' : imageWidthInput
    ;(editor.chain().focus() as any)
      .setImage({
        src: url,
        alt: caption || 'Foto da matéria',
        caption,
        align,
        width,
      })
      .run()
  }

  const handleImageFileUpload = async (file: File | undefined) => {
    if (!file) return
    setUploadingImage(true)
    setUploadError('')
    try {
      const url = await uploadMediaToServer(file)
      if (url) {
        insertConfiguredImage(url)
        setShowImageBox(false)
        setImageUrlInput('')
        setImageAltInput('')
      } else {
        setUploadError('Falha ao enviar imagem (use JPG, PNG, WebP ou GIF até 12 MB).')
      }
    } finally {
      setUploadingImage(false)
    }
  }

  const handleInsertImageByUrl = (e: React.FormEvent) => {
    e.preventDefault()
    if (!imageUrlInput.trim()) return
    insertConfiguredImage(imageUrlInput.trim())
    setShowImageBox(false)
    setImageUrlInput('')
    setImageAltInput('')
  }

  const handleInsertVideoByUrl = (e: React.FormEvent) => {
    e.preventDefault()
    if (!videoUrlInput.trim()) return
    const resolved = resolveVideoInput(videoUrlInput)
    editor
      .chain()
      .focus()
      .insertContent({
        type: resolved.kind === 'embed' ? 'videoEmbed' : 'video',
        attrs: { src: resolved.src },
      })
      .run()
    setShowVideoBox(false)
    setVideoUrlInput('')
  }

  const btnClass = (active: boolean) =>
    `p-1.5 rounded text-xs transition-colors flex items-center justify-center ${
      active ? 'bg-primary text-white' : 'text-slate-700 hover:bg-slate-200/70'
    }`

  return (
    <div className="rounded-lg border border-slate-300 bg-white overflow-visible">
      <div className="border-b border-border bg-slate-50 p-2 rounded-t-lg space-y-1.5 sticky top-14 z-20">
        {/* Row 1 */}
        <div className="flex flex-wrap items-center gap-1.5">
          {!showHtmlSource ? (
            <>
              <button
                type="button"
                onClick={() => editor.chain().focus().undo().run()}
                disabled={!editor.can().undo()}
                className={`${btnClass(false)} disabled:opacity-30`}
                title="Desfazer"
              >
                <Undo2 size={15} />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().redo().run()}
                disabled={!editor.can().redo()}
                className={`${btnClass(false)} disabled:opacity-30`}
                title="Refazer"
              >
                <Redo2 size={15} />
              </button>

              <span className="h-4 w-px bg-slate-300 mx-0.5 hidden sm:inline-block" />

              <select
                value={currentHeadingValue}
                onChange={(e) => handleHeadingChange(e.target.value)}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs font-medium text-slate-700 focus:outline-none focus:border-primary"
              >
                <option value="p">Parágrafo</option>
                <option value="h2">Título (H2)</option>
                <option value="h3">Subtítulo (H3)</option>
                <option value="h4">Subtítulo (H4)</option>
              </select>

              <select
                value={currentFontFamily}
                onChange={(e) => {
                  const v = e.target.value
                  if (!v) editor.chain().focus().unsetFontFamily().run()
                  else editor.chain().focus().setFontFamily(v).run()
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none focus:border-primary"
              >
                <option value="">Fonte padrão</option>
                {FONT_FAMILIES.map((f) => (
                  <option key={f.value} value={f.value}>
                    {f.label}
                  </option>
                ))}
              </select>

              <select
                value={currentFontSize}
                onChange={(e) => {
                  const v = e.target.value
                  if (!v) (editor.chain().focus() as any).unsetFontSize().run()
                  else (editor.chain().focus() as any).setFontSize(v).run()
                }}
                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-700 focus:outline-none focus:border-primary"
              >
                <option value="">Tamanho</option>
                {FONT_SIZES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </>
          ) : (
            <span className="text-xs font-mono font-semibold text-slate-700 px-1">
              Modo HTML — edição direta do código-fonte
            </span>
          )}

          <button
            type="button"
            onClick={handleToggleHtmlMode}
            className={`ml-auto px-2.5 py-1 rounded text-[11px] font-semibold flex items-center gap-1 border shrink-0 ${
              showHtmlSource
                ? 'bg-slate-900 text-white border-slate-900'
                : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-100'
            }`}
          >
            <Code size={13} />
            <span>{showHtmlSource ? 'Modo Visual' : 'Código HTML'}</span>
          </button>
        </div>

        {/* Row 2 */}
        {!showHtmlSource && (
          <div className="flex flex-wrap items-center gap-1 pt-1.5 border-t border-slate-200/80">
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBold().run()}
              className={btnClass(editor.isActive('bold'))}
              title="Negrito"
            >
              <Bold size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleItalic().run()}
              className={btnClass(editor.isActive('italic'))}
              title="Itálico"
            >
              <Italic size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleUnderline().run()}
              className={btnClass(editor.isActive('underline'))}
              title="Sublinhado"
            >
              <UnderlineIcon size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleStrike().run()}
              className={btnClass(editor.isActive('strike'))}
              title="Tachado"
            >
              <Strikethrough size={15} />
            </button>

            <span className="h-4 w-px bg-slate-300 mx-0.5" />

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColorMenu((m) => (m === 'text' ? null : 'text'))}
                className="p-1.5 rounded text-xs text-slate-700 hover:bg-slate-200/70 flex items-center gap-1"
                title="Cor do texto"
              >
                <Type size={15} />
                <span
                  className="w-2.5 h-2.5 rounded-sm border border-slate-300"
                  style={{ backgroundColor: currentTextColor }}
                />
              </button>
              {showColorMenu === 'text' && (
                <div className="absolute left-0 top-full mt-1 z-40 w-44 rounded-md border border-border bg-white p-2 shadow-lg space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {TEXT_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          editor.chain().focus().setColor(c).run()
                          setShowColorMenu(null)
                        }}
                        className="w-5 h-5 rounded border border-slate-300"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().unsetColor().run()
                      setShowColorMenu(null)
                    }}
                    className="text-[11px] font-medium text-primary hover:underline"
                  >
                    Cor padrão
                  </button>
                </div>
              )}
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setShowColorMenu((m) => (m === 'bg' ? null : 'bg'))}
                className="p-1.5 rounded text-xs text-slate-700 hover:bg-slate-200/70 flex items-center gap-1"
                title="Destaque"
              >
                <Highlighter size={15} />
                <span
                  className="w-2.5 h-2.5 rounded-sm border border-slate-300"
                  style={{ backgroundColor: currentBgColor }}
                />
              </button>
              {showColorMenu === 'bg' && (
                <div className="absolute left-0 top-full mt-1 z-40 w-44 rounded-md border border-border bg-white p-2 shadow-lg space-y-2">
                  <div className="flex flex-wrap gap-1.5">
                    {BG_COLORS.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => {
                          editor.chain().focus().setHighlight({ color: c }).run()
                          setShowColorMenu(null)
                        }}
                        className="w-5 h-5 rounded border border-slate-300"
                        style={{ backgroundColor: c }}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      editor.chain().focus().unsetHighlight().run()
                      setShowColorMenu(null)
                    }}
                    className="text-[11px] font-medium text-rose-600 hover:underline"
                  >
                    Remover fundo
                  </button>
                </div>
              )}
            </div>

            <span className="h-4 w-px bg-slate-300 mx-0.5" />

            <button
              type="button"
              onClick={() => editor.chain().focus().setTextAlign('justify').run()}
              className={btnClass(editor.isActive({ textAlign: 'justify' }))}
              title="Justificado"
            >
              <AlignJustify size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().setTextAlign('left').run()}
              className={btnClass(editor.isActive({ textAlign: 'left' }))}
              title="Esquerda"
            >
              <AlignLeft size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().setTextAlign('center').run()}
              className={btnClass(editor.isActive({ textAlign: 'center' }))}
              title="Centralizar"
            >
              <AlignCenter size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().setTextAlign('right').run()}
              className={btnClass(editor.isActive({ textAlign: 'right' }))}
              title="Direita"
            >
              <AlignRight size={15} />
            </button>

            <span className="h-4 w-px bg-slate-300 mx-0.5" />

            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBulletList().run()}
              className={btnClass(editor.isActive('bulletList'))}
              title="Lista"
            >
              <List size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleOrderedList().run()}
              className={btnClass(editor.isActive('orderedList'))}
              title="Lista numerada"
            >
              <ListOrdered size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().toggleBlockquote().run()}
              className={btnClass(editor.isActive('blockquote'))}
              title="Citação"
            >
              <Quote size={15} />
            </button>
            <button
              type="button"
              onClick={() => editor.chain().focus().setHorizontalRule().run()}
              className={btnClass(false)}
              title="Separador"
            >
              <Minus size={15} />
            </button>

            <span className="h-4 w-px bg-slate-300 mx-0.5" />

            <button
              type="button"
              onClick={handleOpenLinkBox}
              className={btnClass(editor.isActive('link') || showLinkBox)}
              title="Link"
            >
              <Link2 size={15} />
            </button>
            {editor.isActive('link') && (
              <button
                type="button"
                onClick={() => editor.chain().focus().unsetLink().run()}
                className={btnClass(false)}
                title="Remover link"
              >
                <Unlink size={15} />
              </button>
            )}
            <button
              type="button"
              onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}
              className={btnClass(false)}
              title="Limpar formatação"
            >
              <RemoveFormatting size={15} />
            </button>
            <button
              type="button"
              onClick={() =>
                (editor.chain().focus() as any).setFontSize('10px').setColor('#64748b').run()
              }
              className="inline-flex items-center gap-1 rounded px-2 py-1 text-[11px] font-medium bg-slate-200/70 text-slate-700 hover:bg-slate-300/70"
              title="Texto pequeno para créditos"
            >
              <FileText size={12} />
              <span>Crédito</span>
            </button>

            <span className="h-4 w-px bg-slate-300 mx-0.5" />

            <button
              type="button"
              onClick={() => {
                const next = !showImageBox
                closeAllPanels()
                setShowImageBox(next)
              }}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold ${
                showImageBox
                  ? 'bg-primary text-white'
                  : 'bg-primary/10 text-primary hover:bg-primary/20'
              }`}
            >
              <ImageIcon size={13} />
              <span>Foto</span>
            </button>

            <button
              type="button"
              onClick={() => {
                const next = !showVideoBox
                closeAllPanels()
                setShowVideoBox(next)
              }}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold ${
                showVideoBox
                  ? 'bg-slate-900 text-white'
                  : 'bg-slate-200/80 text-slate-800 hover:bg-slate-300/80'
              }`}
            >
              <VideoIcon size={13} />
              <span>Vídeo</span>
            </button>
          </div>
        )}

        {/* Selected image toolbar */}
        {!showHtmlSource && isImageSelected && selectedImgAttrs && (
          <div className="mt-1.5 flex flex-wrap items-center gap-2 rounded border border-blue-200 bg-blue-50/80 p-2 text-xs">
            <span className="font-semibold text-primary text-[11px]">Foto:</span>
            {(['left', 'center', 'right', 'full'] as ImageAlign[]).map((align) => (
              <button
                key={align}
                type="button"
                onClick={() =>
                  updateSelectedImage({
                    align,
                    width:
                      align === 'full'
                        ? null
                        : selectedImgAttrs.width || (align === 'center' ? '75%' : '45%'),
                  })
                }
                className={`px-2 py-0.5 rounded text-[11px] font-medium ${
                  (selectedImgAttrs.align || 'full') === align
                    ? 'bg-primary text-white'
                    : 'bg-white text-slate-700 border border-slate-200'
                }`}
              >
                {align === 'left'
                  ? 'Esquerda'
                  : align === 'center'
                  ? 'Centro'
                  : align === 'right'
                  ? 'Direita'
                  : 'Inteira'}
              </button>
            ))}

            <select
              value={
                selectedImgAttrs.width || (selectedImgAttrs.align === 'full' ? '100%' : '48%')
              }
              onChange={(e) => {
                const w = e.target.value
                updateSelectedImage({
                  width: w === '100%' ? null : w,
                  align:
                    w === '100%'
                      ? 'full'
                      : selectedImgAttrs.align === 'full'
                      ? 'left'
                      : selectedImgAttrs.align,
                })
              }}
              className="rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px]"
            >
              {IMAGE_WIDTH_PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>

            <input
              type="text"
              placeholder="Legenda..."
              value={selectedImgAttrs.caption || ''}
              onChange={(e) => updateSelectedImage({ caption: e.target.value || null })}
              className="flex-1 min-w-[140px] rounded border border-blue-200 bg-white px-2 py-0.5 text-[11px]"
            />

            <button
              type="button"
              onClick={() => editor.chain().focus().deleteSelection().run()}
              className="inline-flex items-center gap-1 rounded bg-white border border-rose-200 px-2 py-0.5 text-[11px] text-rose-600 hover:bg-rose-50"
            >
              <Trash2 size={11} /> Remover
            </button>
          </div>
        )}

        {/* Link Box */}
        {showLinkBox && !showHtmlSource && (
          <div className="mt-1.5 flex items-center gap-2 rounded border border-border bg-white p-2">
            <input
              type="text"
              placeholder="https://..."
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  handleApplyLink(e)
                }
              }}
              className="flex-1 rounded border border-slate-300 px-2.5 py-1 text-xs focus:outline-none focus:border-primary"
              autoFocus
            />
            <button
              type="button"
              onClick={handleApplyLink}
              className="rounded bg-primary px-3 py-1 text-xs font-semibold text-white"
            >
              Aplicar
            </button>
            <button
              type="button"
              onClick={() => setShowLinkBox(false)}
              className="p-1 text-slate-400 hover:text-slate-700"
            >
              <X size={14} />
            </button>
          </div>
        )}

        {/* Image Box */}
        {showImageBox && !showHtmlSource && (
          <div className="mt-1.5 rounded border border-border bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">Inserir imagem no corpo</span>
              <button
                type="button"
                onClick={() => setShowImageBox(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid sm:grid-cols-3 gap-2">
              <select
                value={imageAlignInput}
                onChange={(e) => setImageAlignInput(e.target.value as ImageAlign)}
                className="rounded border border-slate-300 px-2 py-1 text-xs"
              >
                <option value="full">Largura total</option>
                <option value="left">Esquerda (com texto ao lado)</option>
                <option value="right">Direita (com texto ao lado)</option>
                <option value="center">Centralizada</option>
              </select>
              <select
                value={imageWidthInput}
                onChange={(e) => setImageWidthInput(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 text-xs"
              >
                {IMAGE_WIDTH_PRESETS.map((p) => (
                  <option key={p.value} value={p.value}>
                    {p.label}
                  </option>
                ))}
              </select>
              <input
                type="text"
                placeholder="Legenda (opcional)"
                value={imageAltInput}
                onChange={(e) => setImageAltInput(e.target.value)}
                className="rounded border border-slate-300 px-2 py-1 text-xs"
              />
            </div>
            <div className="grid sm:grid-cols-2 gap-2 items-center">
              <label className="flex items-center justify-center gap-2 cursor-pointer rounded bg-primary hover:bg-primary-dark text-white px-3 py-1.5 text-xs font-semibold">
                {uploadingImage ? (
                  <>
                    <Loader2 size={13} className="animate-spin" />
                    <span>Enviando...</span>
                  </>
                ) : (
                  <>
                    <Upload size={13} />
                    <span>Enviar do computador</span>
                  </>
                )}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  className="hidden"
                  disabled={uploadingImage}
                  onChange={(e) => {
                    handleImageFileUpload(e.target.files?.[0])
                    e.target.value = ''
                  }}
                />
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  placeholder="Ou cole a URL (https://...)"
                  value={imageUrlInput}
                  onChange={(e) => setImageUrlInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      handleInsertImageByUrl(e)
                    }
                  }}
                  className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
                />
                <button
                  type="button"
                  onClick={handleInsertImageByUrl}
                  className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  Inserir
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Video Box */}
        {showVideoBox && !showHtmlSource && (
          <div className="mt-1.5 rounded border border-border bg-white p-3 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-ink">
                Inserir vídeo (YouTube, Vimeo, Instagram ou MP4)
              </span>
              <button
                type="button"
                onClick={() => setShowVideoBox(false)}
                className="text-slate-400 hover:text-slate-700"
              >
                <X size={14} />
              </button>
            </div>
            <div className="flex items-center gap-2">
              <input
                type="text"
                placeholder="https://youtube.com/watch?v=..."
                value={videoUrlInput}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    handleInsertVideoByUrl(e)
                  }
                }}
                className="flex-1 rounded border border-slate-300 px-2.5 py-1.5 text-xs"
              />
              <button
                type="button"
                onClick={handleInsertVideoByUrl}
                className="rounded bg-slate-900 text-white px-3 py-1.5 text-xs font-semibold"
              >
                Inserir
              </button>
            </div>
          </div>
        )}
      </div>

      {pastingMedia && (
        <div className="flex items-center gap-2 bg-blue-50 border-b border-blue-200 px-4 py-2 text-xs text-primary">
          <Loader2 size={13} className="animate-spin" />
          <span>Processando imagem...</span>
        </div>
      )}

      {uploadError && (
        <div className="flex items-center justify-between gap-2 bg-rose-50 border-b border-rose-200 px-4 py-2 text-xs text-rose-700">
          <span>{uploadError}</span>
          <button type="button" onClick={() => setUploadError('')} className="p-0.5">
            <X size={14} />
          </button>
        </div>
      )}

      {showHtmlSource ? (
        <textarea
          rows={18}
          value={value}
          onChange={(e) => {
            lastExternalValueRef.current = e.target.value
            onChange(e.target.value)
          }}
          spellCheck={false}
          className="w-full p-4 font-mono text-xs leading-relaxed text-slate-900 bg-slate-50 focus:outline-none resize-y rounded-b-lg"
        />
      ) : (
        <EditorContent editor={editor} />
      )}

      <div className="border-t border-border bg-slate-50 px-4 py-1.5 text-[11px] text-slate-500 rounded-b-lg">
        Clique em qualquer imagem no texto para ajustar alinhamento, tamanho ou legenda.
      </div>
    </div>
  )
}
