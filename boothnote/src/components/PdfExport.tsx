import React from 'react';
import {
  Document, Page, Text, View, StyleSheet, PDFViewer, Image, Font
} from '@react-pdf/renderer';
import Modal from './Modal';
import type { Event, ListingRow } from '../types';
import NotoSansJPRegular from '../assets/fonts/NotoSansJP-Regular.ttf';

Font.register({ family: 'NotoSansJP', src: NotoSansJPRegular });
Font.registerHyphenationCallback(word => [word]);

const fmt = (n: number) => `¥${n.toLocaleString()}`;

const styles = StyleSheet.create({
  page: { padding: 32, fontSize: 10, fontFamily: 'NotoSansJP', backgroundColor: '#ffffff' },
  header: { marginBottom: 16, borderBottom: '2pt solid #1e3a5f', paddingBottom: 8 },
  title: { fontSize: 18, fontFamily: 'NotoSansJP', color: '#1e3a5f', marginBottom: 4 },
  subtitle: { fontSize: 10, color: '#6080a0' },
  section: { marginTop: 14 },
  sectionTitle: { fontSize: 12, fontFamily: 'NotoSansJP', color: '#1e3a5f', marginBottom: 6, borderBottom: '1pt solid #d0d8ea', paddingBottom: 3 },
  row: { flexDirection: 'row', alignItems: 'center', marginBottom: 6, padding: 8, backgroundColor: '#f8fafd', borderRadius: 4 },
  thumb: { width: 36, height: 36, borderRadius: 4, marginRight: 10, backgroundColor: '#e0e8f4' },
  goodsInfo: { flex: 1 },
  goodsName: { fontSize: 11, fontFamily: 'NotoSansJP', color: '#1a2a4a', marginBottom: 2 },
  numbers: { flexDirection: 'row', flexWrap: 'wrap' },
  numBox: { marginRight: 14, marginBottom: 2 },
  numLabel: { fontSize: 8, color: '#8090a8' },
  numVal: { fontSize: 10, color: '#1a2a4a' },
  profitGreen: { fontSize: 10, color: '#2a7a4a', fontFamily: 'NotoSansJP' },
  profitRed: { fontSize: 10, color: '#c05030', fontFamily: 'NotoSansJP' },
  summaryBox: { marginTop: 16, padding: 10, backgroundColor: '#e8f0fc', borderRadius: 4 },
  summaryRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 3 },
  summaryLabel: { fontSize: 10, color: '#6080a0' },
  summaryVal: { fontSize: 10, color: '#1a2a4a' },
  summaryTotal: { fontSize: 13, fontFamily: 'NotoSansJP', color: '#1e3a5f' },
  footer: { position: 'absolute', bottom: 20, left: 32, right: 32, textAlign: 'center', fontSize: 8, color: '#a0b0c8' },
});

interface Props {
  event: Event;
  listings: ListingRow[];
  settings: Record<string, string>;
  onClose: () => void;
}

const PdfDoc: React.FC<Props> = ({ event, listings, settings }) => {
  const inclCircle = settings.pdf_include_circle !== 'false';
  const inclThumb = settings.pdf_include_thumbnail !== 'false';
  const inclDetail = settings.pdf_include_detail !== 'false';

  const totalSales = listings.reduce((s, r) => s + r.listing.sell_price * r.listing.sold_quantity, 0);
  const totalProfit = listings.reduce((s, r) => s + (r.listing.sell_price - r.unit_cost) * r.listing.sold_quantity, 0);
  const totalQty = listings.reduce((s, r) => s + r.listing.sold_quantity, 0);

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <View style={styles.header}>
          <Text style={styles.title}>{event.name}</Text>
          <Text style={styles.subtitle}>
            {event.date}
            {inclCircle && settings.circle_name ? `　／　${settings.circle_name}` : ''}
            {inclCircle && settings.author_name ? `　${settings.author_name}` : ''}
          </Text>
        </View>

        <View style={styles.section}>
          <Text style={styles.sectionTitle}>出品グッズ一覧</Text>
          {listings.map(r => {
            const sales = r.listing.sell_price * r.listing.sold_quantity;
            const profit = (r.listing.sell_price - r.unit_cost) * r.listing.sold_quantity;
            return (
              <View key={r.listing.id} style={styles.row}>
                {inclThumb && (r.goods_thumbnail
                  ? <Image src={r.goods_thumbnail} style={styles.thumb} />
                  : <View style={styles.thumb} />)}
                <View style={styles.goodsInfo}>
                  <Text style={styles.goodsName}>{r.goods_name}{r.is_set ? '（セット）' : ''}</Text>
                  {inclDetail && (
                    <View style={styles.numbers}>
                      <View style={styles.numBox}><Text style={styles.numLabel}>販売価格</Text><Text style={styles.numVal}>{fmt(r.listing.sell_price)}</Text></View>
                      <View style={styles.numBox}><Text style={styles.numLabel}>販売数</Text><Text style={styles.numVal}>{r.listing.sold_quantity}個</Text></View>
                      <View style={styles.numBox}><Text style={styles.numLabel}>売上</Text><Text style={styles.numVal}>{fmt(sales)}</Text></View>
                      <View style={styles.numBox}><Text style={styles.numLabel}>推定利益</Text><Text style={profit >= 0 ? styles.profitGreen : styles.profitRed}>{fmt(profit)}</Text></View>
                    </View>
                  )}
                </View>
              </View>
            );
          })}
        </View>

        {inclDetail && (
          <View style={styles.summaryBox}>
            <Text style={[styles.sectionTitle, { borderBottom: 'none', marginBottom: 8 }]}>収支合計</Text>
            <View style={styles.summaryRow}><Text style={styles.summaryLabel}>販売個数</Text><Text style={styles.summaryVal}>{totalQty}個</Text></View>
            <View style={styles.summaryRow}><Text style={styles.summaryLabel}>売上合計</Text><Text style={styles.summaryVal}>{fmt(totalSales)}</Text></View>
            <View style={[styles.summaryRow, { marginTop: 4 }]}><Text style={styles.summaryLabel}>推定利益</Text><Text style={styles.summaryTotal}>{fmt(totalProfit)}</Text></View>
          </View>
        )}

        <Text style={styles.footer}>
          BoothNote{inclCircle && settings.circle_name ? `　${settings.circle_name}` : ''}
        </Text>
      </Page>
    </Document>
  );
};

const PdfExport: React.FC<Props> = ({ event, listings, settings, onClose }) => (
  <Modal title="PDF出力プレビュー" onClose={onClose} width="max-w-4xl">
    <div style={{ height: '70vh' }}>
      <PDFViewer width="100%" height="100%" style={{ border: 'none' }}>
        <PdfDoc event={event} listings={listings} settings={settings} onClose={onClose} />
      </PDFViewer>
    </div>
  </Modal>
);

export default PdfExport;
