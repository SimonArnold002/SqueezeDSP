// Package: github.com/Foxenfurter/foxAudioLib/foxConvolver
// filename foxResampler.go
// Package is designed to manage convolution of Filter Impulse Responses
// includes any logic neeeded to prepare the filter for convolution, such as Resampling and Normalization
package foxResampler

import (
	"bytes"
	"errors"
	"math"
	"os/exec"
	"strconv"
	"strings"

	"bufio"
	"sync"

	"github.com/Foxenfurter/foxAudioLib/foxAudioDecoder/foxWavReader"
)

type Resampler struct {
	InputSamples   [][]float64
	FromSampleRate int
	ToSampleRate   int
	Quality        int
	SOXPath        string
	DebugOn        bool //enables debugging
	DebugFunc      func(string)
	WarningFunc    func(string)
}

const packageName = "foxResampler"

// Init initializes the convolver structure
// supply FIR filter impulse and overlap factor as a value between 0.1 and 0.9
func NewResampler() *Resampler {
	newResampler := Resampler{
		//FilterImpulse: impulse,
		Quality: 0,
	}

	return &newResampler
}

// Function to handle debug calls, allowing for different logging implementations

func (myResampler *Resampler) debug(message string) {
	if myResampler.DebugOn {
		if myResampler.DebugFunc != nil {
			myResampler.DebugFunc(message)
		} else { // if no external debug function available just print the message
			println(message)
		}
	}
}

// Wrapper for sox, which takes the input file and resamples it using the highest quality available to Sox
// the result is returned to a reader and then is decoded as a wav file via channels into a buffer
// this code is faster and produces a better result than my attempts at an all go solution
// Sox is readily available on lms and the location is picked up by the calling application
func (myResampler *Resampler) ReadnResampleFile2Buffer(filePath string) ([][]float64, error) {
	functionName := "ReadnResampleFile2Buffer"
	mySampleRate := strconv.Itoa(myResampler.ToSampleRate)
	// The file's own rate, as the same sox reads it (0 when it cannot say). sox keeps sample values
	// when it resamples, so an impulse response comes back with ToSampleRate / FromSampleRate times
	// its gain: a caller resampling an impulse scales it back by FromSampleRate / ToSampleRate.
	myResampler.FromSampleRate = 0
	if out, err := exec.Command(myResampler.SOXPath, "--i", "-r", filePath).Output(); err == nil {
		if rate, err := strconv.Atoi(strings.TrimSpace(string(out))); err == nil && rate > 0 {
			myResampler.FromSampleRate = rate
		}
	}
	args := []string{
		filePath,
		"-b", "32",
		"-e", "float",
		"-t", "wav", // Explicitly set output format to WAV
		"-", // Output to stdout
		"rate", "-v", "-s", mySampleRate,
	}

	cmd := exec.Command(myResampler.SOXPath, args...)

	// Create a bytes.Buffer to capture the output
	var out bytes.Buffer
	cmd.Stdout = &out

	// Run the command
	err := cmd.Run()
	if err != nil {
		ErrorText := packageName + ":" + functionName + " Error running sox command: " + err.Error()
		return nil, errors.New(ErrorText)
	}
	// The output is now in the 'out' buffer.
	// You can convert it to a bytes.Reader with bytes.NewReader()
	myReader := bytes.NewReader(out.Bytes())
	var myDecoder foxWavReader.WavReader
	myDecoder.Input = bufio.NewReaderSize(myReader, 8192)

	err = myDecoder.DecodeWavHeader()
	if err != nil {
		panic(err)
	}

	var WG sync.WaitGroup
	DecodedSamplesChannel := make(chan [][]float64, 2)
	WG.Add(1)
	go func() {
		defer func() {
			close(DecodedSamplesChannel)
			WG.Done()
		}()
		myDecoder.DecodeInput(DecodedSamplesChannel)

	}()

	mySamples := make([][]float64, myDecoder.NumChannels)
	WG.Add(1)
	go func() {

		defer func() {
			WG.Done()
		}()
		var ResultCounter int

		for decodedResult := range DecodedSamplesChannel {
			// Discard decoded results
			for i := int(0); i < len(decodedResult); i++ {
				mySamples[i] = append(mySamples[i], decodedResult[i]...)
			}

			ResultCounter += len(decodedResult[0])

		}
	}()

	WG.Wait()
	myResampler.debug("ReadnResampleFile2Buffer: " + strconv.Itoa(len(mySamples[0])) + " samples read")

	return mySamples, nil
}

// Precompute for all possible tau positions
type KernelCoeff struct {
	W, Snc float64
}

// The following code is a low pass filter adapted from The SoX Resampler library `libsoxr'
//https://github.com/chirlu/soxr/blob/master/src/filter.c

const (
	PI = math.Pi
)
