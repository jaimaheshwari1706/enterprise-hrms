const { _helpers } = require('../../src/controllers/educationOperations.controller');

describe('education timetable helpers', () => {
  test('converts 24-hour times to minutes since midnight', () => {
    expect(_helpers.toMinutes('00:00', 'Start')).toBe(0);
    expect(_helpers.toMinutes('09:30', 'Start')).toBe(570);
    expect(_helpers.toMinutes('23:59', 'End')).toBe(1439);
  });

  test('rejects malformed time values', () => {
    expect(() => _helpers.toMinutes('24:00', 'Start')).toThrow('Start must use HH:mm');
    expect(() => _helpers.toMinutes('9:30', 'Start')).toThrow('Start must use HH:mm');
  });

  test('uses half-open interval overlap semantics', () => {
    expect(_helpers.rangesOverlap(540, 600, 570, 630)).toBe(true);
    expect(_helpers.rangesOverlap(540, 600, 600, 660)).toBe(false);
    expect(_helpers.rangesOverlap(540, 600, 500, 540)).toBe(false);
  });

  test('calculates attendance percentage excluding excused and medical sessions', () => {
    expect(_helpers.attendancePercentage(8, 10, 2)).toBe(100);
    expect(_helpers.attendancePercentage(6, 10, 2)).toBe(75);
    expect(_helpers.attendancePercentage(0, 2, 2)).toBeNull();
  });
});
