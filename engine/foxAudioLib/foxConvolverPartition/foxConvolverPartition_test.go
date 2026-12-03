package foxConvolverPartition_test

import (
	"fmt"
	"os"
	"testing"

	goDSP "github.com/mjibson/go-dsp/fft"
)

func TestGoDSPFFT(t *testing.T) {
	// Create a list of complex arrays
	inputs := [][]complex128{
		{1 + 1i, 2 + 2i, 3 + 3i, 4 + 4i},
		{1 + 1i, 1 + 1i, 1 + 1i, 1 + 1i},
		{1 + 2i, 2 + 3i, 3 + 4i, 4 + 5i},
	}

	// Expected FFT results
	expected := [][]complex128{
		{10 + 10i, -2 - 2i, -2 - 2i, -2 - 2i},
		{4 + 4i, 0 + 0i, 0 + 0i, 0 + 0i},
		{10 + 14i, -2 - 2i, -2 - 2i, -2 - 2i},
	}

	for i, original := range inputs {
		println("Testing GoDSP  FFT")
		// Compute the FFT
		//"github.com/mjibson/go-dsp/fft"
		fftResult := goDSP.FFT(original)

		fmt.Printf("Input: %v\n", original)
		fmt.Printf("Expected FFT result: %v\n", expected[i])
		fmt.Printf("Actual FFT result: %v\n", fftResult)

		//"github.com/mjibson/go-dsp/fft"
		ifftResult := goDSP.IFFT(fftResult)

		// Compare the original array with the result of the IFFT
		for j, v := range ifftResult {
			// Due to numerical precision issues, we need to round the result
			vRounded := complex(round(real(v)), round(imag(v)))
			if original[j] != vRounded {
				fmt.Printf("Mismatch at index %d: expected %v, got %v\n", j, original[j], vRounded)
			}
		}
		fmt.Println()
	}
}

func round(f float64) float64 {
	if f < 0 {
		return float64(int(f - 0.5))
	}
	return float64(int(f + 0.5))
}

func TestMain(m *testing.M) {
	// Run tests
	fmt.Println("Running DSP Test:")
	exitCode := m.Run()

	// Exit with the test result code
	os.Exit(exitCode)
}
