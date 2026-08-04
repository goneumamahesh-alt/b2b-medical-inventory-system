import React, { useState, useEffect, useContext } from 'react';
import { Download, Printer, FileText, RefreshCw, AlertCircle } from 'lucide-react';
import { jsPDF } from 'jspdf';
import QRCode from 'qrcode';
import { AppContext } from '../App';

export default function QrCodeGenerator({ id, name, sku, batchNumber, expiryDate }) {
  const { showToast } = useContext(AppContext);
  const [pngUrl, setPngUrl] = useState('');
  const [svgString, setSvgString] = useState('');
  const [svgUrl, setSvgUrl] = useState('');
  const [error, setError] = useState(null);
  const [generating, setGenerating] = useState(true);

  // Construct the payload JSON string
  const qrPayload = JSON.stringify({ id, name, sku });

  useEffect(() => {
    generateLocalQrs();
    return () => {
      // Clean up object URLs
      if (svgUrl) {
        URL.revokeObjectURL(svgUrl);
      }
    };
  }, [id, sku]);

  const generateLocalQrs = async () => {
    try {
      setGenerating(true);
      setError(null);

      // 1. Generate High-Resolution PNG Data URL (1200px width for 300+ DPI print layout crispness)
      const pngData = await QRCode.toDataURL(qrPayload, {
        width: 1200,
        margin: 1,
        errorCorrectionLevel: 'H' // High error correction for maximum print scanning tolerance
      });
      setPngUrl(pngData);

      // 2. Generate Scalable Vector SVG
      const svgText = await QRCode.toString(qrPayload, {
        type: 'svg',
        margin: 1,
        errorCorrectionLevel: 'H'
      });
      setSvgString(svgText);

      // Convert SVG string to downloadable blob URL
      const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      setSvgUrl(blobUrl);

    } catch (err) {
      console.error('Offline QR compiling failed:', err);
      setError('Failed to generate high-resolution QR codes locally.');
      showToast('QR Code compilation failure.', 'danger');
    } finally {
      setGenerating(false);
    }
  };

  // 1. Download PNG Image File
  const downloadPng = () => {
    if (!pngUrl) return;
    const link = document.createElement('a');
    link.href = pngUrl;
    link.download = `qr_high_res_${sku || 'product'}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('High-resolution PNG downloaded.', 'success');
  };

  // 2. Download SVG Vector File
  const downloadSvg = () => {
    if (!svgUrl) return;
    const link = document.createElement('a');
    link.href = svgUrl;
    link.download = `qr_vector_${sku || 'product'}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('Vector SVG downloaded.', 'success');
  };

  // 3. Download Single Thermal/Label PDF (60mm x 60mm)
  const downloadSinglePdf = () => {
    if (!pngUrl) return;
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [60, 60] // Custom format size
      });

      const img = new Image();
      img.src = pngUrl;
      img.onload = () => {
        doc.addImage(img, 'PNG', 5, 2, 50, 50);
        
        // Product Metadata descriptions
        doc.setFont('Helvetica', 'bold');
        doc.setFontSize(8);
        doc.text(name, 30, 48, { align: 'center' });
        
        doc.setFont('Helvetica', 'normal');
        doc.setFontSize(7);
        doc.text(`SKU: ${sku}`, 30, 52, { align: 'center' });
        if (batchNumber) {
          doc.text(`Batch: ${batchNumber}`, 30, 55, { align: 'center' });
        }
        
        doc.save(`label_single_${sku}.pdf`);
        showToast('Single PDF Label downloaded.', 'success');
      };
    } catch (e) {
      showToast('Single PDF export failed: ' + e.message, 'danger');
    }
  };

  // 4. Download A4 Label Sheet PDF (3x8 grid = 24 labels per page)
  const downloadA4Pdf = () => {
    if (!pngUrl) return;
    try {
      const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const img = new Image();
      img.src = pngUrl;
      img.onload = () => {
        const cols = 3;
        const rows = 8;
        const labelWidth = 60;
        const labelHeight = 30;
        const colGap = 5;
        const rowGap = 4;
        const startX = 10;
        const startY = 12;

        for (let r = 0; r < rows; r++) {
          for (let c = 0; c < cols; c++) {
            const x = startX + c * (labelWidth + colGap);
            const y = startY + r * (labelHeight + rowGap);

            // Draw light grey dotted border for cutting guidelines
            doc.setDrawColor(220, 220, 220);
            doc.setLineDashPattern([1, 1], 0);
            doc.rect(x, y, labelWidth, labelHeight);

            // Draw QR Code
            doc.addImage(img, 'PNG', x + 2, y + 3, 24, 24);

            // Label text details
            const textX = x + 28;
            doc.setFont('Helvetica', 'bold');
            doc.setFontSize(8);
            const nameLines = doc.splitTextToSize(name, 30);
            doc.text(nameLines, textX, y + 6);

            doc.setFont('Helvetica', 'normal');
            doc.setFontSize(7);
            doc.text(`SKU: ${sku}`, textX, y + 15);
            
            let currentY = y + 19;
            if (batchNumber) {
              doc.text(`Batch: ${batchNumber}`, textX, currentY);
              currentY += 4;
            }
            if (expiryDate) {
              doc.text(`Exp: ${expiryDate}`, textX, currentY);
            }
          }
        }
        
        doc.save(`labels_sheet_a4_${sku}.pdf`);
        showToast('A4 label sheet PDF downloaded successfully.', 'success');
      };
    } catch (e) {
      showToast('A4 sheet PDF export failed: ' + e.message, 'danger');
    }
  };

  // 5. Print Single Label (Opens system printer drawer for 60x60mm cut size)
  const printSingleLabel = () => {
    if (!pngUrl) return;
    try {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        throw new Error('Popup blocker prevented opening the print drawer.');
      }

      printWindow.document.write(`
        <html>
          <head>
            <title>Print Label - ${sku}</title>
            <style>
              body {
                margin: 0;
                padding: 10px;
                display: flex;
                flex-direction: column;
                align-items: center;
                justify-content: center;
                height: 100vh;
                font-family: Arial, sans-serif;
                text-align: center;
                background-color: white;
                color: black;
              }
              .label-card {
                border: 1px solid #000;
                padding: 15px;
                border-radius: 8px;
                display: inline-flex;
                flex-direction: column;
                align-items: center;
                width: 55mm;
                height: 55mm;
                box-sizing: border-box;
              }
              img {
                width: 32mm;
                height: 32mm;
                margin-bottom: 5px;
              }
              .name {
                font-weight: bold;
                font-size: 10pt;
                max-width: 50mm;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
              }
              .sku {
                font-size: 8pt;
                color: #555;
                margin-top: 2px;
              }
              @media print {
                body { margin: 0; padding: 0; }
                .label-card { border: none; }
                @page { size: 60mm 60mm; margin: 0; }
              }
            </style>
          </head>
          <body onload="window.print(); window.close();">
            <div class="label-card">
              <img src="${pngUrl}" />
              <div class="name">${name}</div>
              <div class="sku">SKU: ${sku}</div>
              ${batchNumber ? `<div style="font-size: 8pt; color: #777;">Batch: ${batchNumber}</div>` : ''}
            </div>
          </body>
        </html>
      `);
      printWindow.document.close();
      showToast('Single label print drawer opened.', 'info');
    } catch (e) {
      showToast('Printing failed: ' + e.message, 'danger');
    }
  };

  // 6. Print A4 Label Sheet directly
  const printA4Sheet = () => {
    if (!pngUrl) return;
    try {
      const printWindow = window.open('', '_blank');
      if (!printWindow) {
        throw new Error('Popup blocker prevented opening the print window.');
      }

      let labelsHtml = '';
      for (let i = 0; i < 24; i++) {
        labelsHtml += `
          <div class="label-card">
            <div class="qr-col">
              <img src="${pngUrl}" />
            </div>
            <div class="text-col">
              <div class="name">${name}</div>
              <div class="sku">SKU: ${sku}</div>
              ${batchNumber ? `<div class="batch">Batch: ${batchNumber}</div>` : ''}
              ${expiryDate ? `<div class="expiry">Exp: ${expiryDate}</div>` : ''}
            </div>
          </div>
        `;
      }

      printWindow.document.write(`
        <html>
          <head>
            <title>Print A4 Sheet - ${sku}</title>
            <style>
              body {
                margin: 0;
                padding: 12mm 10mm;
                background-color: white;
                font-family: Arial, sans-serif;
                box-sizing: border-box;
              }
              .grid-container {
                display: grid;
                grid-template-columns: repeat(3, 60mm);
                grid-auto-rows: 30mm;
                column-gap: 5mm;
                row-gap: 4mm;
                justify-content: center;
              }
              .label-card {
                border: 1px dashed #ccc;
                border-radius: 4px;
                padding: 3mm;
                display: flex;
                box-sizing: border-box;
                align-items: center;
                overflow: hidden;
                background: white;
              }
              .qr-col {
                width: 22mm;
                height: 22mm;
                margin-right: 2mm;
                flex-shrink: 0;
              }
              .qr-col img {
                width: 100%;
                height: 100%;
                display: block;
              }
              .text-col {
                display: flex;
                flex-direction: column;
                justify-content: center;
                font-size: 7.5pt;
                line-height: 1.2;
                overflow: hidden;
              }
              .name {
                font-weight: bold;
                font-size: 8pt;
                margin-bottom: 2px;
                overflow: hidden;
                display: -webkit-box;
                -webkit-line-clamp: 2;
                -webkit-box-orient: vertical;
              }
              .sku {
                font-family: monospace;
                color: #333;
              }
              .batch, .expiry {
                color: #555;
              }
              @media print {
                body { padding: 12mm 10mm; }
                .label-card { border: 1px solid #eee; }
                @page { size: A4; margin: 0; }
              }
            </style>
          </head>
          <body onload="window.print(); window.close();">
            <div class="grid-container">
              ${labelsHtml}
            </div>
          </body>
        </html>
      `);
      printWindow.document.close();
      showToast('A4 sheet print drawer opened.', 'info');
    } catch (e) {
      showToast('Printing A4 sheet failed: ' + e.message, 'danger');
    }
  };

  if (generating) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', padding: '24px', gap: '12px' }}>
        <RefreshCw size={24} className="spin" color="var(--text-secondary)" />
        <span style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>Compiling high-resolution vectors...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        padding: '24px',
        gap: '12px',
        backgroundColor: 'var(--accent-danger-bg)',
        border: '1px solid var(--accent-danger)',
        borderRadius: 'var(--radius-md)',
        color: 'var(--accent-danger)',
        textAlign: 'center'
      }}>
        <AlertCircle size={28} />
        <span style={{ fontSize: '13px', fontWeight: '600' }}>{error}</span>
        <button className="btn" onClick={generateLocalQrs} style={{ fontSize: '12px', marginTop: '6px' }}>
          <RefreshCw size={12} style={{ marginRight: '6px' }} />
          Retry
        </button>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '20px' }}>
      
      {/* Live Preview Pane */}
      <div style={{
        padding: '16px',
        border: '1px solid var(--border-color)',
        borderRadius: 'var(--radius-md)',
        background: '#ffffff',
        boxShadow: 'var(--shadow-sm)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        width: '180px'
      }}>
        <img 
          src={pngUrl} 
          alt={`Local QR preview for ${name}`}
          style={{ width: '150px', height: '150px', display: 'block' }}
        />
        <span style={{ fontSize: '10px', color: 'var(--text-muted)', marginTop: '8px', fontWeight: '500' }}>
          SCANNABLE PREVIEW
        </span>
      </div>

      {/* Operation Buttons Grid */}
      <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
        <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '4px' }}>
          Export File Formats
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
          <button className="btn" onClick={downloadPng} style={{ fontSize: '12px', padding: '10px' }}>
            <Download size={14} style={{ marginRight: '6px' }} />
            High-Res PNG
          </button>
          <button className="btn" onClick={downloadSvg} style={{ fontSize: '12px', padding: '10px' }}>
            <Download size={14} style={{ marginRight: '6px' }} />
            Vector SVG
          </button>
        </div>

        <div style={{ fontSize: '12px', fontWeight: '600', color: 'var(--text-secondary)', borderBottom: '1px solid var(--border-color)', paddingBottom: '4px', marginTop: '10px' }}>
          Print Layout Documents
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: '10px' }}>
          <button className="btn" onClick={downloadSinglePdf} style={{ fontSize: '12px', padding: '10px' }}>
            <FileText size={14} style={{ marginRight: '6px' }} />
            PDF 60x60mm
          </button>
          <button className="btn" onClick={downloadA4Pdf} style={{ fontSize: '12px', padding: '10px' }}>
            <FileText size={14} style={{ marginRight: '6px' }} />
            PDF A4 Grid (24)
          </button>
          <button className="btn btn-primary" onClick={printSingleLabel} style={{ fontSize: '12px', padding: '10px' }}>
            <Printer size={14} style={{ marginRight: '6px' }} />
            Print Single
          </button>
          <button className="btn btn-primary" onClick={printA4Sheet} style={{ fontSize: '12px', padding: '10px' }}>
            <Printer size={14} style={{ marginRight: '6px' }} />
            Print A4 Grid
          </button>
        </div>
      </div>

    </div>
  );
}
