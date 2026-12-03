package foxPEQ_test

import (
	"fmt"
	"os"
	"testing"
	"time"

	"github.com/Foxenfurter/foxAudioLib/foxAudioEncoder" // Import your package

	"github.com/Foxenfurter/foxAudioLib/foxPEQ"
)

func TestPEQBiquad(t *testing.T) {
	println("Testing Biquad with foxPEQ")
	sampleRate := 96000
	bitDepth := 24
	testImpulseFilename := "c:/temp/TestBiquadUsingFoxPEQ.wav"
	dtStartRun := time.Now()

	var err error

	// Matches 82.5 - 75 phon
	myPEQFilter := foxPEQ.NewPEQFilter(sampleRate, 15)

	err = myPEQFilter.CalcBiquadFilter("lowshelf", 80, 1.8, 0.41, "Q")
	if err != nil {
		fmt.Printf("Invalid filter definitio, %s \n", err.Error())
	}
	err = myPEQFilter.CalcBiquadFilter("highshelf", 6300, 0.25, 0.41, "Q")
	if err != nil {
		fmt.Printf("Invalid filter definitio, %s \n", err.Error())
	}
	err = myPEQFilter.CalcBiquadFilter("peak", 2400, -1.8, 0.17, "Q")
	if err != nil {
		fmt.Printf("Invalid filter definitio, %s \n", err.Error())
	}
	err = myPEQFilter.CalcBiquadFilter("lowshelf", 35, 0.25, 1.25, "Q")
	if err != nil {
		fmt.Printf("Invalid filter definitio, %s \n", err.Error())
	}
	err = myPEQFilter.CalcBiquadFilter("peak", 1200, 0.25, 1.4, "Q")
	if err != nil {
		fmt.Printf("Invalid filter definitio, %s \n", err.Error())
	}

	fmt.Printf("Number of filters created: %v\n", len(myPEQFilter.FilterCoefficients))
	fmt.Printf("now generate impulses: \n")

	myPEQFilter.GenerateFilterImpulse()
	fmt.Printf("impulse created - length: %v \n", len(myPEQFilter.Impulse))

	// Create a StreamManager instance

	impulseLength := len(myPEQFilter.Impulse)
	fmt.Println("Copy Impulse")
	InputImpulse := [][]float64{myPEQFilter.Impulse}
	fmt.Println("calculate data Size")
	dataSize := impulseLength * 1 * (bitDepth / 8)
	fmt.Println("Setting up Encoder")
	myEncoder := foxAudioEncoder.AudioEncoder{
		Type:        "Wav",
		SampleRate:  sampleRate,
		BitDepth:    bitDepth, // Adjust as needed
		NumChannels: 1,
		Size:        int64(dataSize), // Size for a 5-second file (adjust as needed)
		Filename:    testImpulseFilename,
	}
	fmt.Println("Test: Creating new Encoder...")
	// Create encoder
	err = myEncoder.Initialise()
	if err != nil {
		fmt.Println("Test: panic on New Header...")
		panic(err)
	}
	err = myEncoder.EncodeData(InputImpulse)
	if err != nil {
		fmt.Println("Test: panic on New Encoder...")
		panic(err)
	}

	fmt.Printf("Wav  created: %s %v %v \n", testImpulseFilename, sampleRate, bitDepth)

	fmt.Printf("Time taken: %s\n", time.Since(dtStartRun))
}

func TestPEQLoudness(t *testing.T) {
	println("Testing Loudness with foxPEQ")
	sampleRate := 96000
	bitDepth := 24

	dtStartRun := time.Now()
	listeningLevelInPhon := 75.0
	testImpulseFilename := "c:/temp/TestLoudnessUsingFoxPEQ.wav"
	var err error

	myPEQFilter := foxPEQ.NewPEQFilter(sampleRate, 15)

	myLoudnessFilter := foxPEQ.NewLoudness()
	myLoudnessFilter.PlaybackPhon = listeningLevelInPhon

	dfpl, err := myLoudnessFilter.DifferentialSPL(1.0)
	if err != nil {
		fmt.Printf("DifferentialSPL error unable to proceed - %s", err.Error())
		return
	}
	err = myPEQFilter.GenerateEQLoudnessFilter(dfpl)
	if err != nil {
		fmt.Printf("Invalid filter definitio, %s \n", err.Error())
		return
	}
	myPEQFilter.GenerateFilterImpulse()

	fmt.Printf("impulse created - length: %v \n", len(myPEQFilter.Impulse))

	// Create a StreamManager instance

	impulseLength := len(myPEQFilter.Impulse)
	fmt.Println("Copy Impulse")
	InputImpulse := [][]float64{myPEQFilter.Impulse}
	fmt.Println("calculate data Size")
	dataSize := impulseLength * 1 * (bitDepth / 8)
	fmt.Println("Setting up Encoder")
	myEncoder := foxAudioEncoder.AudioEncoder{
		Type:        "Wav",
		SampleRate:  sampleRate,
		BitDepth:    bitDepth, // Adjust as needed
		NumChannels: 1,
		Size:        int64(dataSize), // Size for a 5-second file (adjust as needed)
		Filename:    testImpulseFilename,
	}
	fmt.Println("Test: Creating new Encoder...")
	// Create encoder
	err = myEncoder.Initialise()
	if err != nil {
		fmt.Println("Test: panic on New Header...")
		panic(err)
	}
	err = myEncoder.EncodeData(InputImpulse)
	if err != nil {
		fmt.Println("Test: panic on New Encoder...")
		panic(err)
	}

	fmt.Printf("Wav  created: %s %v %v \n", testImpulseFilename, sampleRate, bitDepth)

	fmt.Printf("Time taken: %s\n", time.Since(dtStartRun))
}

func TestMain(m *testing.M) {
	// Run tests
	fmt.Println("Running DSP Test:")
	exitCode := m.Run()

	// Exit with the test result code
	os.Exit(exitCode)
}
