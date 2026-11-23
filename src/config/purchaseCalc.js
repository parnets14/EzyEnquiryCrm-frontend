/**
 * purchaseCalc.js — compute every number shown on a Stone Calculator purchase sheet.
 * Final Total = Sub Total (rows) + GST amount + Loading + Unloading + Transportation + Insurance.
 */
import { rowArea, fmtArea } from './stoneUnits'

export function calcPurchase(sheet) {
  const inU = sheet.inputUnit || 'inch'
  const outU = sheet.outputUnit || 'feet'
  const qtyOn = sheet.quantityOption !== false
  const rows = (sheet.rows || []).map((r, i) => {
    const area   = Number(fmtArea(rowArea(r.length, r.width, inU, outU)))
    const pieces = qtyOn ? (parseFloat(r.pieces) || 1) : 1
    const rate   = parseFloat(r.purchaseRate) || 0
    return { no: i + 1, length: r.length, width: r.width, pieces, area, totalArea: +(area * pieces).toFixed(2), rate, amount: +(area * pieces * rate).toFixed(2), remarks: r.remarks || '' }
  })
  const totalArea   = +rows.reduce((a, r) => a + r.totalArea, 0).toFixed(2)
  const totalPieces = rows.reduce((a, r) => a + r.pieces, 0)
  const subTotal    = +rows.reduce((a, r) => a + r.amount, 0).toFixed(2)
  const gst       = parseFloat(sheet.gstAmount) || 0
  const loading   = parseFloat(sheet.loadingCharge) || 0
  const unloading = parseFloat(sheet.unloadingCharge) || 0
  const transport = parseFloat(sheet.transportCharge) || 0
  const insurance = parseFloat(sheet.insuranceCharge) || 0
  const additional = +(loading + unloading + transport + insurance).toFixed(2)
  const finalTotal = +(subTotal + gst + additional).toFixed(2)
  const blockNo   = sheet.blockNo   || sheet.rows?.find(r => r.blockNo)?.blockNo     || ''
  const thickness = sheet.thickness || sheet.rows?.find(r => r.thickness)?.thickness || ''
  return { rows, totalArea, totalPieces, subTotal, gst, loading, unloading, transport, insurance, additional, finalTotal, blockNo, thickness, qtyOn, inU, outU }
}
