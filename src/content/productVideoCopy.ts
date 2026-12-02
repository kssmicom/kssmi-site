interface ProductVideoCopy {
  title: string;
  description: string;
  play: string;
  error: string;
  open: string;
}

export const productVideoCopy: Record<string, ProductVideoCopy> = {
  en: { title: 'See the frame in motion', description: 'Take a closer look at the frame from different angles.', play: 'Play product video', error: 'The video could not be played. Try again or open it directly.', open: 'Open video' },
  zh: { title: '动态了解这款镜架', description: '通过视频，从不同角度查看镜架。', play: '播放产品视频', error: '视频暂时无法播放，请重试或直接打开视频。', open: '打开视频' },
  it: { title: 'Guarda la montatura in movimento', description: 'Osserva la montatura da diverse angolazioni.', play: 'Riproduci il video del prodotto', error: 'Impossibile riprodurre il video. Riprova o aprilo direttamente.', open: 'Apri il video' },
  es: { title: 'Mira la montura en movimiento', description: 'Observa la montura desde distintos ángulos.', play: 'Reproducir vídeo del producto', error: 'No se pudo reproducir el vídeo. Inténtalo de nuevo o ábrelo directamente.', open: 'Abrir vídeo' },
  fr: { title: 'Découvrez la monture en mouvement', description: 'Observez la monture sous différents angles.', play: 'Lire la vidéo du produit', error: 'La vidéo ne peut pas être lue. Réessayez ou ouvrez-la directement.', open: 'Ouvrir la vidéo' },
  de: { title: 'Die Fassung in Bewegung erleben', description: 'Betrachten Sie die Fassung aus verschiedenen Blickwinkeln.', play: 'Produktvideo abspielen', error: 'Das Video konnte nicht abgespielt werden. Versuchen Sie es erneut oder öffnen Sie es direkt.', open: 'Video öffnen' },
  pt: { title: 'Veja a armação em movimento', description: 'Observe a armação de diferentes ângulos.', play: 'Reproduzir vídeo do produto', error: 'Não foi possível reproduzir o vídeo. Tente novamente ou abra-o diretamente.', open: 'Abrir vídeo' },
  ru: { title: 'Посмотрите оправу в движении', description: 'Рассмотрите оправу с разных ракурсов.', play: 'Воспроизвести видео товара', error: 'Не удалось воспроизвести видео. Попробуйте ещё раз или откройте его напрямую.', open: 'Открыть видео' },
  ja: { title: '動画で見るフレーム', description: 'さまざまな角度からフレームをご覧ください。', play: '製品動画を再生', error: '動画を再生できませんでした。再試行するか、動画を直接開いてください。', open: '動画を開く' },
  tr: { title: 'Çerçeveyi hareket halinde görün', description: 'Çerçeveyi farklı açılardan yakından inceleyin.', play: 'Ürün videosunu oynat', error: 'Video oynatılamadı. Tekrar deneyin veya doğrudan açın.', open: 'Videoyu aç' },
  ar: { title: 'شاهد الإطار أثناء الحركة', description: 'ألقِ نظرة أقرب على الإطار من زوايا مختلفة.', play: 'تشغيل فيديو المنتج', error: 'تعذر تشغيل الفيديو. حاول مرة أخرى أو افتحه مباشرة.', open: 'فتح الفيديو' },
  ko: { title: '영상으로 보는 안경테', description: '다양한 각도에서 안경테를 자세히 살펴보세요.', play: '제품 동영상 재생', error: '동영상을 재생할 수 없습니다. 다시 시도하거나 직접 열어 주세요.', open: '동영상 열기' },
  hi: { title: 'फ्रेम को वीडियो में देखें', description: 'फ्रेम को अलग-अलग कोणों से करीब से देखें।', play: 'उत्पाद वीडियो चलाएँ', error: 'वीडियो नहीं चल सका। फिर से कोशिश करें या इसे सीधे खोलें।', open: 'वीडियो खोलें' },
  vi: { title: 'Xem gọng kính chuyển động', description: 'Khám phá gọng kính từ nhiều góc nhìn.', play: 'Phát video sản phẩm', error: 'Không thể phát video. Hãy thử lại hoặc mở trực tiếp.', open: 'Mở video' },
  jv: { title: 'Deleng bingkai ing video', description: 'Deleng bingkai luwih cedhak saka macem-macem sudut.', play: 'Puter video produk', error: 'Video ora bisa diputer. Coba maneh utawa bukak langsung.', open: 'Bukak video' },
  ms: { title: 'Lihat bingkai dalam gerakan', description: 'Lihat bingkai dengan lebih dekat dari pelbagai sudut.', play: 'Mainkan video produk', error: 'Video tidak dapat dimainkan. Cuba lagi atau buka terus.', open: 'Buka video' },
  tg: { title: 'Чорчӯбаро дар ҳаракат бинед', description: 'Чорчӯбаро аз кунҷҳои гуногун аз наздик тамошо кунед.', play: 'Пахши видеои маҳсулот', error: 'Видео пахш нашуд. Дубора кӯшиш кунед ё онро мустақим кушоед.', open: 'Кушодани видео' },
};
