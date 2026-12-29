export function pageNumbers(current, total) {
    const numbers = [...new Set([1, current - 1, current, current + 1, total])]
        .filter(n => n >= 1 && n <= total).sort((a, b) => a - b);
    return numbers.flatMap((n, i) => i && n - numbers[i - 1] > 1 ? ['…', n] : [n]);
}
