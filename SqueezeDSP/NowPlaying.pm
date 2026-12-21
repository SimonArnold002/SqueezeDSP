package Plugins::SqueezeDSP::NowPlaying;
# Now playing on LMS 9.2: what our streams really send the player.
#
# LMS 9.2 shows a transcoded stream's own rate, depth and bitrate, but for a transcode it can only guess them (44.1k or
# 48k, the source's depth), so a stream through our engine would show that whatever it sends (352.8k after Upsample,
# DSD256 from the converter). LMS asks a plugin first, through Slim::Player::Song::handleSampleAndBitrate; earlier LMS
# never calls it. The bitrate LMS works out from the answer also sizes its buffer.
#
# This hook reads each of our commands as LMS built it (Status::streamOutput): FLAC or WAV at its rate and depth, DSF
# at its DSD rate, 1-bit. Reduced streams (MP3, Opus, Ogg) and streams not ours go to whatever hook was there before.
#
# LMS has only one such hook, and another plugin can replace ours later (DSDPlayer does on 9.2). So ours is put back
# on top at each of our streams' start, just before LMS asks, keeping the one it found as the next in line.
use strict;

# where streamStart leaves the command on LMS's transcoder
use constant KEY => 'sqdsp_command';

my $installed;

# Puts our hook in place, keeping the one before it and a guard against calling itself.
sub install {
    my $cur = Slim::Player::Song->can('handleSampleAndBitrate');
    return 1 if $cur && $installed && $cur == $installed;
    my $prev = $cur;
    my $state = {};
    $installed = sub {
        return undef if $state->{busy};
        local $state->{busy} = 1;
        return _hook($prev, @_);
    };
    no strict 'refs';
    no warnings 'redefine';
    *{'Slim::Player::Song::handleSampleAndBitrate'} = $installed;
    return 1;
}

# At each of our streams' start (Upsample.pm's wrap): keeps the command on its transcoder, which LMS hands to the hook
# once the pipeline is open, and puts our hook back on top if another took its place. Our rules only.
sub streamStart {
    my ( $t, $command ) = @_;
    return unless defined $command && Plugins::SqueezeDSP::Gapless::ours($t);
    $t->{ +KEY } = $command;
    install();
}

sub _hook {
    my $prev = shift;
    my ( $song, $t ) = @_;
    my $r = eval { result($t) };
    return $r if $r;
    return undef unless $prev;
    return $prev->(@_);
}

# What one of our streams sends the player, as LMS takes it: { bitrate, sampleSize, sampleRate }, or undef (not ours,
# a reduced stream, or the command couldn't be read).
sub result {
    my $t = shift;
    return undef unless ref $t eq 'HASH' && defined $t->{ +KEY };
    my $client = Slim::Player::Client::getClient( $t->{clientid} );
    my $o = Plugins::SqueezeDSP::Status::streamOutput( $t->{ +KEY }, $t->{clientid}, $t->{sampleRate}, $client )
        or return undef;
    return undef if $o->{reduced};
    if ( ( $o->{format} // '' ) eq 'DSF' ) {
        return undef unless ( $o->{dsd} // '' ) =~ /^\d+$/ && $o->{dsd} > 0;
        return { bitrate => undef, sampleSize => 1, sampleRate => 0 + $o->{dsd} };
    }
    return undef unless ( $o->{rate} // '' ) =~ /^\d+$/ && $o->{rate} > 0;
    my $bits = ( $o->{bits} // '' ) =~ /^\d+$/ ? 0 + $o->{bits} : 24;
    return { bitrate => undef, sampleSize => $bits, sampleRate => 0 + $o->{rate} };
}

1;
