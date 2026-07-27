   
                                                    
  
                                                                             
                                                                            
                                                                        
  
                                                                          
                                                                          
                                                                      
   

export const PAGE = {
  width: 595.28,
  height: 841.89,
  marginTop: 48,
  marginBottom: 48,
  marginLeft: 40,
  marginRight: 40,
} as const;

export const CONTENT_WIDTH = PAGE.width - PAGE.marginLeft - PAGE.marginRight;

export const CONTENT_LEFT = PAGE.marginLeft;

export const CONTENT_RIGHT = PAGE.width - PAGE.marginRight;

export const COVER_BAND_HEIGHT = 168;

                                                                     
export const CONTENT_TOP = 72;

export const CONTENT_BOTTOM = 780;

                                                                           
export const HEADER_HEIGHT = 44;

export const CARD_HEIGHT = 82;

export const CARD_GAP = 8;

export const CHART_HEIGHT = 132;

export const TABLE_HEADER_HEIGHT = 18;

export const TABLE_LINE_HEIGHT = 11;

export const TABLE_ROW_HEIGHT = 14;

export const HEADING_GAP = 22;

export const HEADING_RULE_GAP = 8;

export const BLOCK_GAP = 10;

export const COLORS = {
  ink: '#0F172A',
  muted: '#64748B',
  faint: '#94A3B8',
  accent: '#2563EB',
  accentTint: '#93C5FD',
  surface: '#F8FAFC',
  headerFill: '#EEF3F9',
  border: '#E2E8F0',
  band: '#0F2A44',
  bandText: '#CBD5E1',
  success: '#15803D',
  warning: '#B45309',
  danger: '#B91C1C',
  white: '#FFFFFF',
} as const;

export interface TextStyle {
  readonly size: number;
  readonly height: number;
  readonly bold: boolean;
  readonly color: string;
}

export const STYLES = {
  coverTitle: { size: 22, height: 28, bold: true, color: COLORS.white },
  coverSubtitle: { size: 10, height: 15, bold: false, color: COLORS.bandText },
  wordmark: { size: 11, height: 14, bold: true, color: COLORS.white },
  heading: { size: 13, height: 19, bold: true, color: COLORS.ink },
  subheading: { size: 9, height: 13, bold: true, color: COLORS.muted },
  body: { size: 9, height: 13, bold: false, color: COLORS.ink },
  small: { size: 7.5, height: 11, bold: false, color: COLORS.muted },
  table: { size: 8, height: TABLE_LINE_HEIGHT, bold: false, color: COLORS.ink },
  tableHead: { size: 8, height: TABLE_LINE_HEIGHT, bold: true, color: COLORS.ink },
  metricValue: { size: 17, height: 22, bold: true, color: COLORS.ink },
  metricLabel: { size: 7.5, height: 11, bold: true, color: COLORS.muted },
  coverMeta: { size: 7.5, height: 11, bold: false, color: COLORS.muted },
} as const;

   
                                                             
  
                                                                             
                                                             
   
export function baselineOf(top: number, style: TextStyle): number {
  return top + style.height - (style.size >= 9 ? 3 : 2);
}
