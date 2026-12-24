import { useEffect, useRef } from 'react';
import JsBarcode from 'jsbarcode';

interface BarcodeSvgProps {
  value: string;
  height?: number;
  width?: number;
  className?: string;
}

export function BarcodeSvg({
  value,
  height = 42,
  width = 1.6,
  className = '',
}: BarcodeSvgProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);

  useEffect(() => {
    if (!svgRef.current || !value.trim()) return;
    try {
      JsBarcode(svgRef.current, value.trim(), {
        format: 'CODE128',
        width,
        height,
        displayValue: true,
        fontSize: 11,
        margin: 6,
        background: '#FFFFFF',
        lineColor: '#14233C',
      });
    } catch {
      // Ignore invalid barcode characters gracefully
    }
  }, [value, height, width]);

  if (!value.trim()) return null;

  return (
    <div className={`inline-block rounded bg-white p-1.5 border border-[#E6DFC8] ${className}`}>
      <svg ref={svgRef} />
    </div>
  );
}
