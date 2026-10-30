import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { App } from './App';

describe('App', () => {
  it('renders the title and the pending API status', () => {
    const html = renderToString(<App />);
    expect(html).toContain('Smart Apartment');
    expect(html).toContain('Đang kiểm tra kết nối');
  });
});
