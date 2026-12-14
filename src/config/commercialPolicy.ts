import type { LANGUAGES } from '../translations';
import { warrantyPolicy } from './warrantyPolicy.ts';
import { shippingPolicy } from './shippingPolicy.ts';

type PolicyCopy = {
  warrantyLabel: string;
  warranty: string;
  returns: string;
  deliveryLabel: string;
  delivery: string;
  arrival: string;
};

const { monthsFromReceipt: months, arrivalReportDays: days } = warrantyPolicy;
const { incoterm } = shippingPolicy;
const copy = {
  en: {
    warrantyLabel: "Warranty and returns",
    warranty: `We replace products with manufacturing or quality defects free of charge for ${months} months from receipt. Damage caused by misuse is excluded. We confirm who pays international replacement shipping separately.`,
    returns: "Return conditions for custom OEM/ODM orders and samples are governed by the written terms agreed by both parties.",
    deliveryLabel: "Delivery",
    delivery: `Our standard terms are ${incoterm} Shenzhen. Door-to-door delivery is quoted separately for each destination.`,
    arrival: `The ${days}-day window for reporting issues on arrival does not shorten the warranty.`,
  },
  zh: {
    warrantyLabel: "质保与退换",
    warranty: `自签收之日起 ${months} 个月内，因制造缺陷或质量问题可免费更换，人为损坏除外。更换产生的国际运费由哪一方承担，另行确认。`,
    returns: "OEM/ODM 定制订单及样品的退货条件以双方书面约定为准。",
    deliveryLabel: "交货方式",
    delivery: `默认采用 ${incoterm} 深圳工厂交货。门到门配送按目的地单独报价。`,
    arrival: `到货问题的 ${days} 天反馈期不缩短质保期限。`,
  },
  de: {
    warrantyLabel: "Garantie und Rückgabe",
    warranty: `Bei Herstellungs- oder Qualitätsmängeln ersetzen wir die Ware innerhalb von ${months} Monaten ab Erhalt kostenlos. Schäden durch unsachgemäße Handhabung sind ausgeschlossen. Wer den internationalen Versand des Ersatzes bezahlt, vereinbaren wir gesondert.`,
    returns: "Für die Rückgabe von OEM/ODM-Sonderanfertigungen und Mustern gelten die schriftlich vereinbarten Bedingungen.",
    deliveryLabel: "Lieferung",
    delivery: `Standard ist ${incoterm} Shenzhen. Für die Lieferung bis zur Haustür erstellen wir je nach Zielort ein separates Angebot.`,
    arrival: `Die Meldefrist von ${days} Tagen für bei Ankunft festgestellte Probleme verkürzt die Garantiezeit nicht.`,
  },
  fr: {
    warrantyLabel: "Garantie et retours",
    warranty: `Nous remplaçons gratuitement les produits présentant un défaut de fabrication ou de qualité pendant ${months} mois à compter de la réception. Les dommages dus à une mauvaise utilisation sont exclus. La prise en charge du transport international du remplacement est convenue séparément.`,
    returns: "Les conditions de retour des commandes personnalisées OEM/ODM et des échantillons sont celles convenues par écrit entre les deux parties.",
    deliveryLabel: "Livraison",
    delivery: `Nos conditions standard sont ${incoterm} Shenzhen. La livraison porte à porte fait l’objet d’un devis séparé selon la destination.`,
    arrival: `Le délai de ${days} jours pour signaler un problème à la réception ne réduit pas la durée de la garantie.`,
  },
  es: {
    warrantyLabel: "Garantía y devoluciones",
    warranty: `Reemplazamos sin coste los productos con defectos de fabricación o calidad durante ${months} meses desde la recepción. Se excluyen los daños por mal uso. Acordamos por separado quién paga el envío internacional de la reposición.`,
    returns: "Las condiciones de devolución de pedidos personalizados OEM/ODM y muestras se rigen por lo acordado por escrito entre ambas partes.",
    deliveryLabel: "Entrega",
    delivery: `La condición habitual es ${incoterm} Shenzhen. El envío puerta a puerta se cotiza por separado según el destino.`,
    arrival: `El plazo de ${days} días para comunicar incidencias a la llegada no acorta la garantía.`,
  },
  it: {
    warrantyLabel: "Garanzia e resi",
    warranty: `Sostituiamo gratuitamente i prodotti con difetti di fabbricazione o qualità entro ${months} mesi dal ricevimento. Sono esclusi i danni da uso improprio. Concordiamo separatamente chi sostiene le spese di spedizione internazionale della sostituzione.`,
    returns: "Per i resi degli ordini personalizzati OEM/ODM e dei campioni valgono le condizioni concordate per iscritto dalle parti.",
    deliveryLabel: "Consegna",
    delivery: `La resa standard è ${incoterm} Shenzhen. La consegna porta a porta viene quotata a parte in base alla destinazione.`,
    arrival: `Il termine di ${days} giorni per segnalare problemi alla consegna non riduce la durata della garanzia.`,
  },
  pt: {
    warrantyLabel: "Garantia e devoluções",
    warranty: `Substituímos gratuitamente produtos com defeitos de fabricação ou qualidade por ${months} meses a partir do recebimento. Danos por uso indevido ficam excluídos. A responsabilidade pelo frete internacional da reposição é definida à parte.`,
    returns: "As condições de devolução de encomendas personalizadas OEM/ODM e amostras seguem o acordo escrito entre as partes.",
    deliveryLabel: "Entrega",
    delivery: `A condição padrão é ${incoterm} Shenzhen. A entrega porta a porta é cotada à parte conforme o destino.`,
    arrival: `O prazo de ${days} dias para comunicar problemas na entrega não reduz a garantia.`,
  },
  ru: {
    warrantyLabel: "Гарантия и возврат",
    warranty: `В течение ${months} месяцев с момента получения мы бесплатно заменяем изделия с производственными дефектами или недостатками качества. Повреждения по вине пользователя не покрываются. Оплату международной доставки замены согласовываем отдельно.`,
    returns: "Условия возврата индивидуальных заказов OEM/ODM и образцов определяются письменным соглашением сторон.",
    deliveryLabel: "Доставка",
    delivery: `Стандартные условия — ${incoterm} Шэньчжэнь. Стоимость доставки до двери рассчитывается отдельно по адресу назначения.`,
    arrival: `Срок в ${days} дня для сообщения о проблемах при получении не сокращает гарантию.`,
  },
  ar: {
    warrantyLabel: "الضمان والإرجاع",
    warranty: `نستبدل المنتجات التي بها عيوب تصنيع أو جودة مجانًا خلال ${months} شهرًا من الاستلام. لا يشمل الضمان الأضرار الناتجة عن سوء الاستخدام. نحدد باتفاق منفصل من يتحمل تكاليف الشحن الدولي للبديل.`,
    returns: "تخضع شروط إرجاع طلبات OEM/ODM المخصصة والعينات لما يتفق عليه الطرفان كتابةً.",
    deliveryLabel: "التسليم",
    delivery: `نعتمد التسليم من المصنع في شنتشن (${incoterm}). نقدّم عرض سعر منفصلًا للتوصيل من الباب إلى الباب حسب الوجهة.`,
    arrival: `مهلة الإبلاغ عن المشكلات عند الاستلام وهي ${days} أيام لا تقلص مدة الضمان.`,
  },
  ja: {
    warrantyLabel: "保証と返品",
    warranty: `お受け取りから${months}か月以内に製造上の欠陥や品質不良があった場合は無償で交換します。誤使用による破損は対象外です。交換品の国際送料の負担者は別途協議します。`,
    returns: "OEM/ODM の特注品およびサンプルの返品条件は、双方が書面で合意した内容に従います。",
    deliveryLabel: "配送",
    delivery: `標準条件は深圳工場渡し（${incoterm}）です。ドアツードア配送はお届け先ごとに別途お見積もりします。`,
    arrival: `到着時の問題を報告するための${days}日間の期限によって保証期間が短くなることはありません。`,
  },
  ko: {
    warrantyLabel: "품질 보증 및 반품",
    warranty: `수령일로부터 ${months}개월 동안 제조 결함이나 품질 문제가 있는 제품은 무상으로 교환합니다. 사용자 과실로 인한 파손은 제외됩니다. 교환품의 국제 배송비 부담 주체는 별도로 협의합니다.`,
    returns: "OEM/ODM 맞춤 주문 및 샘플의 반품 조건은 양측이 서면으로 합의한 내용에 따릅니다.",
    deliveryLabel: "배송",
    delivery: `기본 조건은 선전 공장 인도(${incoterm})입니다. 문전 배송은 목적지별로 별도 견적을 제공합니다.`,
    arrival: `수령 시 발견한 문제를 신고하는 ${days}일의 기한이 보증 기간을 단축하지 않습니다.`,
  },
  tr: {
    warrantyLabel: "Garanti ve iade",
    warranty: `Teslim aldığınız tarihten itibaren ${months} ay boyunca üretim veya kalite kusuru olan ürünleri ücretsiz değiştiriyoruz. Kullanıcı hatasından kaynaklanan hasarlar kapsam dışıdır. Değişim ürününün uluslararası kargo ücretini kimin ödeyeceğini ayrıca kararlaştırıyoruz.`,
    returns: "Özel OEM/ODM siparişlerinin ve numunelerin iade koşulları tarafların yazılı anlaşmasına tabidir.",
    deliveryLabel: "Teslimat",
    delivery: `Standart koşulumuz ${incoterm} Shenzhen’dir. Kapıdan kapıya teslimat için varış noktasına göre ayrı teklif veriyoruz.`,
    arrival: `Teslimatta görülen sorunlar için ${days} günlük bildirim süresi garantiyi kısaltmaz.`,
  },
  vi: {
    warrantyLabel: "Bảo hành và đổi trả",
    warranty: `Chúng tôi thay miễn phí sản phẩm có lỗi sản xuất hoặc chất lượng trong ${months} tháng kể từ ngày nhận hàng. Không áp dụng cho hư hỏng do người dùng gây ra. Hai bên thỏa thuận riêng về bên chịu phí vận chuyển quốc tế cho hàng thay thế.`,
    returns: "Điều kiện trả hàng đối với đơn hàng OEM/ODM tùy chỉnh và hàng mẫu tuân theo thỏa thuận bằng văn bản giữa hai bên.",
    deliveryLabel: "Giao hàng",
    delivery: `Điều kiện mặc định là ${incoterm} Thâm Quyến. Dịch vụ giao hàng tận nơi được báo giá riêng theo điểm đến.`,
    arrival: `Thời hạn ${days} ngày để báo vấn đề khi nhận hàng không làm giảm thời gian bảo hành.`,
  },
  ms: {
    warrantyLabel: "Waranti dan pemulangan",
    warranty: `Kami menggantikan produk yang mengalami kecacatan pembuatan atau masalah kualiti secara percuma selama ${months} bulan dari tarikh penerimaan. Kerosakan akibat kesilapan pengguna tidak dilindungi. Pihak yang menanggung kos penghantaran antarabangsa bagi produk gantian ditentukan secara berasingan.`,
    returns: "Syarat pemulangan pesanan khas OEM/ODM dan sampel tertakluk pada persetujuan bertulis kedua-dua pihak.",
    deliveryLabel: "Penghantaran",
    delivery: `Syarat standard ialah ${incoterm} Shenzhen. Penghantaran dari pintu ke pintu disebut harga secara berasingan mengikut destinasi.`,
    arrival: `Tempoh ${days} hari untuk melaporkan masalah semasa penerimaan tidak memendekkan waranti.`,
  },
  jv: {
    warrantyLabel: "Garansi lan pamulangan",
    warranty: `Kita ngganti produk sing cacat pabrik utawa duwe masalah kualitas kanthi gratis sajrone ${months} sasi wiwit barang ditampa. Karusakan amarga kesalahane pangguna ora kalebu. Sing nanggung ongkos kirim internasional kanggo barang pangganti disepakati kapisah.`,
    returns: "Syarat mbalekake pesenan khusus OEM/ODM lan sampel manut kesepakatan tinulis saka loro pihak.",
    deliveryLabel: "Pangiriman",
    delivery: `Syarat baku yaiku ${incoterm} Shenzhen. Rega pangiriman saka lawang menyang lawang ditawakake kapisah miturut tujuan.`,
    arrival: `Wates wektu ${days} dina kanggo nglaporake masalah nalika barang ditampa ora nyuda wektu garansi.`,
  },
  hi: {
    warrantyLabel: "वारंटी और वापसी",
    warranty: `डिलीवरी मिलने की तारीख से ${months} महीने तक निर्माण या गुणवत्ता दोष वाले उत्पाद हम निःशुल्क बदलते हैं। उपयोगकर्ता की गलती से हुई क्षति इसमें शामिल नहीं है। बदले गए उत्पाद के अंतरराष्ट्रीय शिपिंग शुल्क का भुगतान कौन करेगा, यह अलग से तय किया जाता है।`,
    returns: "OEM/ODM कस्टम ऑर्डर और नमूने लौटाने की शर्तें दोनों पक्षों की लिखित सहमति के अनुसार तय होती हैं।",
    deliveryLabel: "डिलीवरी",
    delivery: `मानक शर्त ${incoterm} शेन्ज़ेन है। घर तक डिलीवरी का अलग कोटेशन गंतव्य के अनुसार दिया जाता है।`,
    arrival: `डिलीवरी के समय मिली समस्या की सूचना देने की ${days} दिन की अवधि से वारंटी की अवधि कम नहीं होती।`,
  },
  tg: {
    warrantyLabel: "Кафолат ва баргардондан",
    warranty: `Маҳсулоти дорои нуқсони истеҳсолӣ ё мушкили сифатро дар давоми ${months} моҳ аз рӯзи қабул ройгон иваз мекунем. Осеби бо айби истифодабаранда расида ба кафолат дохил намешавад. Пардохти хароҷоти интиқоли байналмилалии моли ивазшударо алоҳида мувофиқа мекунем.`,
    returns: "Шартҳои баргардонидани фармоишҳои махсуси OEM/ODM ва намунаҳо тибқи созишномаи хаттии тарафҳо муайян мешаванд.",
    deliveryLabel: "Расонидан",
    delivery: `Шарти маъмул ${incoterm} Шэнчжэн аст. Нархи расонидан аз дар то дар вобаста ба макони таъинот алоҳида пешниҳод мешавад.`,
    arrival: `Муҳлати ${days} рӯз барои хабар додан аз мушкилоти ҳангоми қабул муҳлати кафолатро кӯтоҳ намекунад.`,
  },
} satisfies Record<(typeof LANGUAGES)[number], PolicyCopy>;

export function commercialPolicy(lang: string): PolicyCopy {
  if (!Object.hasOwn(copy, lang)) throw new Error(`Missing commercial policy for ${lang}`);
  return copy[lang as keyof typeof copy];
}
