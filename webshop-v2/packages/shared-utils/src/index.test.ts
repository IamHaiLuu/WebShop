import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  removeVietnameseAccents,
  matchesIgnoringAccents,
  formatUsdPrice,
  convertUsdToVnpayAmounts,
} from './index';

describe('shared-utils', () => {
  it('removes Vietnamese diacritics including đ/Đ accurately', () => {
    assert.equal(removeVietnameseAccents('Đồng hồ đeo tay Dương Hải Lưu'), 'dong ho deo tay duong hai luu');
    assert.equal(matchesIgnoringAccents('Đồng hồ đeo tay chất lượng cao', 'dong ho'), true);
    assert.equal(matchesIgnoringAccents('Máy tính xách tay', 'dien thoai'), false);
  });

  it('formats USD prices consistently with legacy UI', () => {
    assert.equal(formatUsdPrice('21.35'), '$21.35');
    assert.equal(formatUsdPrice(190), '$190.00');
    assert.equal(formatUsdPrice(1234.5, false), '1,234.50');
  });

  it('converts USD to VND and VNPay minor units without float drift', () => {
    const res = convertUsdToVnpayAmounts('21.35', 25000);
    assert.equal(res.amountUsdCents, 2135);
    assert.equal(res.amountVnd, 533750);
    assert.equal(res.vnpAmountMinor, 53375000);
  });
});
